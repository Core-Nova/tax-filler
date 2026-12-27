import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { MemoryRateLimiter, type RateLimiter } from '../rateLimit.js';
import {
  VatBulkBody,
  VatEntryListQuery,
  VatFilesBody,
  VatFirmMonthParams,
  VatLayoutQuery,
  VatMonthsQuery,
  VatPeriodListQuery,
  VatSnapshotFileParams,
} from '../schemas/firmAccounting.js';
import { IdempotencyKey, RecordBody, RecordIdParams } from '../schemas/firm.js';
import type { ScreenOutcome } from '../services/firmScreens.js';
import { passCall, withLabels, type RecordCall, type RecordProxy } from '../services/records.js';
import { getCall, layoutCall, monthViewCall, periodPath, slowCall } from '../services/vatCalls.js';
import { vatDueDates } from '../services/vatDue.js';
import { VatImportPreviewService } from '../services/vatImportPreview.js';
import { VatMonthService } from '../services/vatMonths.js';
import { registerAccountingRecords, sendAccounting } from './firmAccounting.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, passThrough, problem, upstreamFailure } from './problem.js';

/** A package is at most 8 MiB of files (tax-engine's limit), a third more as base64, and the JSON around it. */
const VAT_IMPORT_BODY_LIMIT = 12 * 1024 * 1024;

/** How many packages one member may send in a window; each is read whole by the services behind. */
export interface VatImportLimit {
  limiter: RateLimiter;
  limit: number;
  windowSeconds: number;
}

/** Without Redis (tests, a BFF built by hand) the count is the process's own. */
const defaultLimit = (): VatImportLimit => ({
  limiter: new MemoryRateLimiter(),
  limit: 30,
  windowSeconds: 600,
});

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** Sends a composed answer, the refusal of a read it needs, or 502/504 when a service did not answer. */
async function sendComposed<T>(
  req: FastifyRequest,
  reply: FastifyReply,
  work: () => Promise<ScreenOutcome<T>>,
) {
  try {
    const outcome = await work();
    if (!outcome.ok) return await passThrough(req, reply, outcome.response);
    return await reply.code(200).send(outcome.value);
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

function registerMonthLists(app: FastifyInstance, records: RecordProxy) {
  const months = new VatMonthService(records.upstream);
  app.get('/api/firm/v1/vat/months', async (req, reply) => {
    const query = VatMonthsQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return sendComposed(req, reply, () => months.ofEntity(callerOf(req), query.data));
  });

  app.get('/api/firm/v1/vat/months/:period', async (req, reply) => {
    const params = VatFirmMonthParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return sendComposed(req, reply, () => months.ofFirm(callerOf(req), params.data.period));
  });

  // the workspace of a month needs only its own last day, not the lists around it
  app.get('/api/firm/v1/vat/due/:period', async (req, reply) => {
    const params = VatFirmMonthParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const { period } = params.data;
    const due = await vatDueDates(records.upstream, callerOf(req).token, [period]);
    return reply.code(200).send({ period, due: due.get(period) ?? null });
  });

  app.get('/api/firm/v1/vat/layout', async (req, reply) => {
    const query = VatLayoutQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'taxengine', callerOf(req).token, layoutCall(query.data.year)),
    );
  });
}

function registerViewRoute(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/vat/periods/:id/view', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, async () => {
      const caller = callerOf(req);
      const res = await passCall(
        records,
        'accounting',
        caller.token,
        monthViewCall(params.data.id),
      );
      if (res.status !== 200) return res;
      const view = res.body as { period: unknown };
      const period = withLabels(view.period, 'vat-periods', caller.language);
      return { ...res, body: { ...view, period } };
    });
  });
}

function registerEntryCommands(app: FastifyInstance, records: RecordProxy) {
  app.post('/api/firm/v1/vat/periods/:id/entries/bulk', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = VatBulkBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const path = `${periodPath(params.data.id)}/entries/bulk`;
    const call: RecordCall = { method: 'POST', path, body: body.data, headers: {} };
    return sendAccounting(req, reply, records, slowCall(call));
  });

  // a proposal (`dryRun`) needs no key; the service asks for one when the rows are to be stored
  app.post('/api/firm/v1/vat/periods/:id/postings', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = RecordBody.safeParse(req.body);
    const header = req.headers['idempotency-key'];
    const key = header === undefined ? undefined : IdempotencyKey.safeParse(header);
    if (!body.success || key?.success === false) return invalid(req, reply);
    const headers: Record<string, string> = key?.success ? { 'idempotency-key': key.data } : {};
    const path = `${periodPath(params.data.id)}/postings`;
    const call: RecordCall = { method: 'POST', path, body: body.data, headers };
    return sendAccounting(req, reply, records, slowCall(call));
  });
}

/** True when the member sent too many packages; the 429 is then sent. */
async function tooMany(req: FastifyRequest, reply: FastifyReply, limit: VatImportLimit) {
  const { memberId } = callerOf(req).claims;
  const verdict = await limit.limiter.hit('vat-import', memberId, limit.limit, limit.windowSeconds);
  if (verdict.allowed) return false;
  reply.header('retry-after', String(verdict.retryAfterSeconds));
  await problem(req, reply, 429, 'rate_limited', 'Too many requests');
  return true;
}

function registerImportRoutes(app: FastifyInstance, records: RecordProxy, limit: VatImportLimit) {
  const previews = new VatImportPreviewService(records.upstream);
  const options = { bodyLimit: VAT_IMPORT_BODY_LIMIT, config: { uploadRefusals: true } };

  app.post('/api/firm/v1/vat/periods/:id/imports/preview', options, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = VatFilesBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    if (await tooMany(req, reply, limit)) return reply;
    const { token } = callerOf(req);
    return sendComposed(req, reply, () => previews.preview(token, params.data.id, body.data.files));
  });

  app.post('/api/firm/v1/vat/periods/:id/imports', options, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = VatFilesBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    if (await tooMany(req, reply, limit)) return reply;
    const path = `${periodPath(params.data.id)}/imports`;
    const call: RecordCall = { method: 'POST', path, body: body.data, headers: {} };
    return sendAccounting(req, reply, records, slowCall(call));
  });
}

function registerSnapshotRoutes(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/vat/periods/:id/snapshots', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return sendAccounting(req, reply, records, getCall(`${periodPath(params.data.id)}/snapshots`));
  });

  // one file of one close, byte for byte; an attachment, never cached
  app.get('/api/firm/v1/vat/periods/:id/snapshots/:revision/files/:name', async (req, reply) => {
    const params = VatSnapshotFileParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const { id, revision, name } = params.data;
    const path = `${periodPath(id)}/snapshots/${String(revision)}/files/${name}`;
    try {
      const res = await passCall(records, 'accounting', callerOf(req).token, getCall(path));
      if (!res.file) return await passThrough(req, reply, res);
      return await reply
        .code(200)
        .header('content-type', 'application/octet-stream')
        .header('content-disposition', `attachment; filename="${name}"`)
        .header('x-content-type-options', 'nosniff')
        .header('cache-control', 'private, no-store')
        .send(res.file.bytes);
    } catch (e) {
      req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
      return upstreamFailure(req, reply, e);
    }
  });
}

/**
 * The VAT months of client entities (TX15, TX17, flag `firm.accounting`, decided by accounting-service: 404 while off):
 * months, ledger entries, imports, moves and the files of each close, passed on with the member's token, and three
 * composed reads (an entity's months with result, the firm's month, an import's preview). accounting-service decides
 * every permission. Nothing of a ledger, a file or an identifier is logged, and nothing is sent to the revenue agency.
 */
export function registerFirmVatRoutes(
  app: FastifyInstance,
  records: RecordProxy,
  limit: VatImportLimit = defaultLimit(),
): void {
  registerAccountingRecords(app, records, {
    path: '/v1/vat/periods',
    copy: 'vat-periods',
    listQuery: VatPeriodListQuery,
    slowMoves: true,
    deletable: true,
  });
  registerAccountingRecords(app, records, {
    path: '/v1/vat/entries',
    copy: 'vat-entries',
    listQuery: VatEntryListQuery,
    deletable: true,
  });
  registerMonthLists(app, records);
  registerViewRoute(app, records);
  registerEntryCommands(app, records);
  registerImportRoutes(app, records, limit);
  registerSnapshotRoutes(app, records);
}
