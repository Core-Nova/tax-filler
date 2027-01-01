import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { uuid } from '../schemas/formats.js';
import { type AppContext, ifMatchOf, invalid, isOk, relay, up } from '../appShared.js';
import type { UpstreamResponse } from '../upstream.js';
import { CaseParams } from './caseRoutes.js';
import { problem, upstreamFailure } from './problem.js';

const DocParams = z.object({ id: uuid(), documentId: uuid() });
const DocType = z.string().regex(/^[a-z0-9_]{1,40}$/);
const FieldMap = z.record(z.string().regex(/^[A-Za-z0-9_.-]{1,60}$/), z.unknown());
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // document-service's limit (P08: 413 here, before any call)
const CreateDoc = z.object({
  docTypeHint: DocType.optional(),
  contentType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
  size: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
  filename: z.string().min(1).max(255),
});
const ConfirmBody = z.object({ fields: FieldMap });
const ManualBody = z.object({ docType: DocType, fields: FieldMap });
const PlacementBody = z.object({ docType: DocType }).strict();
const PageFile = z.string().regex(/^\d{1,3}\.png$/);

interface CaseDocEntry {
  documentId: string;
  docType?: string | null;
  source: string;
  status: string;
  warnings?: unknown[];
  at?: string;
  /** Short name from the type's labelField (an employer or recipient name), when filled in (J08). */
  label?: string | null;
  /** The type the person put the document under (TX21), whatever was read. */
  placedType?: string | null;
  /** The rule pack has no such type: the return takes nothing from the document (TX21). */
  outsideReturn?: boolean;
}

/**
 * The type a stored document is shown as when it is not the one read: typed by hand over a scan it is the type the values
 * were typed for (TX21: a document kept on a tile of another type), and so is one whose type was not recognised.
 */
function typeOver(d: unknown, e: CaseDocEntry): { docType?: string } {
  const typed = e.source === 'TYPED' || (d as { docType?: unknown }).docType === 'unknown';
  return e.docType && typed ? { docType: e.docType } : {};
}

/** One call to filing-service, with a limit; any problem returns nothing (the user sees no error). */
async function caseDocuments(
  ctx: AppContext,
  token: string,
  caseId: string,
): Promise<CaseDocEntry[]> {
  const proposalTimeoutMs = ctx.deps.proposalTimeoutMs ?? 2000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<UpstreamResponse>((resolve) => {
    timer = setTimeout(() => resolve({ status: 504, body: undefined }), proposalTimeoutMs);
  });
  const r = await Promise.race([up(ctx.filing.caseDocuments(token, caseId)), limit]);
  clearTimeout(timer);
  const list = (r.body as { documents?: unknown } | undefined)?.documents;
  if (!isOk(r) || !Array.isArray(list)) return [];
  return list.filter(
    (e): e is CaseDocEntry =>
      typeof (e as CaseDocEntry)?.documentId === 'string' &&
      typeof (e as CaseDocEntry).source === 'string' &&
      typeof (e as CaseDocEntry).status === 'string',
  );
}

/**
 * Adds what filing-service knows to the documents from document-service, from one call: scanned
 * documents get their proposal status (`confirmed: true` once the user confirmed), typed-by-hand
 * ones get `typed: true`. A typed document that document-service never saw (the user typed it
 * without uploading) is added as its own entry. If filing-service does not answer, the list is
 * left as document-service reported it.
 */
function withFilingState(stored: unknown[], entries: CaseDocEntry[]): unknown[] {
  if (entries.length === 0) return stored;
  const byId = new Map(entries.map((e) => [e.documentId, e]));
  const seen = new Set<string>();
  const merged = stored.map((d) => {
    const id = (d as { documentId?: unknown })?.documentId;
    const e = typeof id === 'string' ? byId.get(id) : undefined;
    if (!e) return d;
    seen.add(e.documentId);
    return {
      ...(d as object),
      source: e.source,
      proposalStatus: e.status,
      ...(e.source === 'TYPED' ? { typed: true } : {}),
      ...typeOver(d, e),
      ...(e.placedType ? { placedType: e.placedType } : {}),
      ...(e.outsideReturn ? { outsideReturn: true } : {}),
      ...(e.source === 'SCANNED' && e.status === 'confirmed' ? { confirmed: true } : {}),
      ...(e.warnings && e.warnings.length > 0 ? { warnings: e.warnings } : {}),
      ...(e.label ? { label: e.label } : {}),
    };
  });
  const typedOnly = entries
    .filter((e) => e.source === 'TYPED' && !seen.has(e.documentId))
    .map((e) => ({
      documentId: e.documentId,
      status: 'done',
      docType: e.docType ?? null,
      source: 'TYPED',
      typed: true,
      ...(e.label ? { label: e.label } : {}),
      ...(e.at ? { createdAt: e.at, updatedAt: e.at } : {}),
    }));
  return [...merged, ...typedOnly];
}

function documentsOf(r: UpstreamResponse): unknown[] {
  const v = (r.body as { documents?: unknown } | undefined)?.documents;
  return isOk(r) && Array.isArray(v) ? v : [];
}

async function listDocuments(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = CaseParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
  const { token } = req.auth;
  const [needed, stored, entries] = await Promise.all([
    up(ctx.filing.requiredDocuments(token, params.data.id)),
    up(ctx.documents.list(token, params.data.id)),
    caseDocuments(ctx, token, params.data.id),
  ]);
  // access problems are never softened: a stranger must not see an empty-but-fine page
  for (const r of [needed, stored]) {
    if (r.status === 403 || r.status === 404) return relay(req, reply, r);
  }
  if (!isOk(needed) && !isOk(stored)) return relay(req, reply, needed);
  const result: Record<string, unknown> = {
    required: documentsOf(needed),
    documents: withFilingState(documentsOf(stored), entries),
  };
  // either half may be missing while the other service is down: show what we have
  if (!isOk(needed) || !isOk(stored)) result.partial = true;
  return reply.send(result);
}

async function requiredDocuments(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = CaseParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
  return relay(req, reply, await up(ctx.filing.requiredDocuments(req.auth.token, params.data.id)));
}

async function documentFields(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = z.object({ id: uuid(), docType: DocType }).safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_type_unknown', 'Not found');
  return relay(
    req,
    reply,
    await up(ctx.filing.documentFields(req.auth.token, params.data.id, params.data.docType)),
  );
}

async function documentValues(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
  reply.header('cache-control', 'no-store');
  return relay(
    req,
    reply,
    await up(ctx.filing.documentValues(req.auth.token, params.data.id, params.data.documentId)),
  );
}

async function createDocument(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = CaseParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
  const declared = (req.body as { size?: unknown } | undefined)?.size;
  if (typeof declared === 'number' && declared > MAX_UPLOAD_BYTES) {
    return problem(req, reply, 413, 'file_too_large', 'The file is larger than 20 MB');
  }
  const body = CreateDoc.safeParse(req.body);
  if (!body.success) return invalid(req, reply);
  const found = await up(ctx.filing.getCase(req.auth.token, params.data.id));
  if (!isOk(found)) return relay(req, reply, found);
  const taxYear = (found.body as { taxYear?: unknown } | undefined)?.taxYear;
  if (typeof taxYear !== 'number') {
    return problem(req, reply, 502, 'upstream_error', 'Please try again');
  }
  const { docTypeHint, ...rest } = body.data;
  return relay(
    req,
    reply,
    await up(
      ctx.documents.create(req.auth.token, {
        caseId: params.data.id,
        taxYear,
        ...(docTypeHint ? { typeHint: docTypeHint } : {}),
        ...rest,
      }),
    ),
  );
}

async function completeDocument(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
  return relay(
    req,
    reply,
    await up(ctx.documents.complete(req.auth.token, params.data.documentId)),
  );
}

async function getDocument(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
  return relay(req, reply, await up(ctx.documents.get(req.auth.token, params.data.documentId)));
}

async function deleteDocument(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
  // What the user confirmed or typed lives in filing-service: remove it first (it moves the case
  // version). A document it does not know (a scan nobody confirmed) is only in document-service.
  const stored = await up(
    ctx.filing.removeDocument(
      req.auth.token,
      params.data.id,
      params.data.documentId,
      ifMatchOf(req),
    ),
  );
  if (!isOk(stored) && stored.status !== 404) return relay(req, reply, stored);
  const file = await up(ctx.documents.remove(req.auth.token, params.data.documentId));
  // a typed document never reached document-service: its "not found" is fine when filing removed it
  if (isOk(stored) && (isOk(file) || file.status === 404)) return reply.code(200).send(stored.body);
  return relay(req, reply, file);
}

async function pageImage(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.extend({ file: PageFile }).safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'page_not_found', 'Not found');
  const page = Number.parseInt(params.data.file, 10);
  let res;
  try {
    res = await ctx.documents.pageImage(req.auth.token, params.data.documentId, page);
  } catch (e) {
    return upstreamFailure(req, reply, e, 'upstream_error');
  }
  if (res.status !== 200 || !Buffer.isBuffer(res.body)) return relay(req, reply, res);
  // the page holds personal data: cache only in this browser, and only briefly
  return reply
    .code(200)
    .header('cache-control', 'private, max-age=300')
    .type('image/png')
    .send(res.body);
}

async function documentText(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
  reply.header('cache-control', 'no-store');
  return relay(req, reply, await up(ctx.documents.text(req.auth.token, params.data.documentId)));
}

async function getProposal(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
  return relay(
    req,
    reply,
    await up(ctx.filing.proposal(req.auth.token, params.data.id, params.data.documentId)),
  );
}

async function confirmProposal(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
  const body = ConfirmBody.safeParse(req.body);
  if (!body.success) return invalid(req, reply);
  return relay(
    req,
    reply,
    await up(
      ctx.filing.confirm(
        req.auth.token,
        params.data.id,
        params.data.documentId,
        body.data.fields,
        ifMatchOf(req),
      ),
    ),
  );
}

async function manualDocument(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
  const body = ManualBody.safeParse(req.body);
  if (!body.success) return invalid(req, reply);
  return relay(
    req,
    reply,
    await up(ctx.filing.manual(req.auth.token, params.data.id, params.data.documentId, body.data)),
  );
}

/** TX21: "keep it here" and "move it to ...": the type the person keeps a document under. */
async function placeDocument(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = DocParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'document_not_found', 'Not found');
  const body = PlacementBody.safeParse(req.body);
  if (!body.success) return invalid(req, reply);
  const { id, documentId } = params.data;
  return relay(
    req,
    reply,
    await up(ctx.filing.placeDocument(req.auth.token, id, documentId, body.data.docType)),
  );
}

/** The documents of a case: list, required, fields, values, upload, complete, get, delete, pages and proposals. */
export function registerCaseDocumentRoutes(ctx: AppContext): void {
  const { app } = ctx;
  const base = '/api/v1/cases/:id';
  app.get(`${base}/documents`, async (req, reply) => listDocuments(ctx, req, reply));
  app.get(`${base}/documents/required`, async (req, reply) => requiredDocuments(ctx, req, reply));
  app.get(`${base}/documents/fields/:docType`, async (req, reply) =>
    documentFields(ctx, req, reply),
  );
  app.get(`${base}/documents/:documentId/values`, async (req, reply) =>
    documentValues(ctx, req, reply),
  );
  app.post(`${base}/documents`, async (req, reply) => createDocument(ctx, req, reply));
  app.post(`${base}/documents/:documentId/complete`, async (req, reply) =>
    completeDocument(ctx, req, reply),
  );
  app.get(`${base}/documents/:documentId`, async (req, reply) => getDocument(ctx, req, reply));
  app.delete(`${base}/documents/:documentId`, async (req, reply) =>
    deleteDocument(ctx, req, reply),
  );
  app.get(`${base}/documents/:documentId/pages/:file`, async (req, reply) =>
    pageImage(ctx, req, reply),
  );
  app.get(`${base}/documents/:documentId/text`, async (req, reply) =>
    documentText(ctx, req, reply),
  );
  app.get(`${base}/proposals/:documentId`, async (req, reply) => getProposal(ctx, req, reply));
  app.post(`${base}/proposals/:documentId/confirm`, async (req, reply) =>
    confirmProposal(ctx, req, reply),
  );
  app.put(`${base}/documents/:documentId/placement`, async (req, reply) =>
    placeDocument(ctx, req, reply),
  );
  app.post(`${base}/documents/:documentId/manual`, async (req, reply) =>
    manualDocument(ctx, req, reply),
  );
}
