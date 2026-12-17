import type { Readable } from 'node:stream';
import type { FinishFilingClient } from '../clients/finishFiling.js';
import type { SubmissionClient } from '../clients/submission.js';
import {
  type CaseSummary,
  type Computation,
  type MissingEntry,
  type Localized,
  type Outcome,
  type Preparation,
  type SavedOutcome,
  ok,
} from '../models/finish.js';
import { targetOfMissing } from './editTargets.js';
import { buildReview } from './reviewBuilder.js';
import { asObject, attempt, failureOf, isSuccess, passThrough } from './upstreamOutcome.js';

export interface Principal {
  token: string;
}

/** Budget for the optional document lookup that names the tile behind an `item:` ref. */
const DOC_LOOKUP_MS = 2000;
const MISSING_KINDS = ['QUESTION', 'DOCUMENT', 'DETAIL'];
const CURRENCIES: readonly CaseSummary['currency'][] = ['BGN', 'EUR'];
const CASE_STATUSES: readonly CaseSummary['status'][] = [
  'in_progress',
  'ready_for_review',
  'prepared',
  'awaiting_client_approval',
  'approved',
  'filed',
  'abandoned',
];

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

export interface PdfResult {
  stream: Readable;
  filename: string;
}

/** The BFF's own preparation shape: the ids and the version, nothing else from the service. */
export function toPreparation(raw: unknown): Preparation | null {
  const p = asObject(raw);
  if (
    typeof p.id !== 'string' ||
    typeof p.caseId !== 'string' ||
    typeof p.caseVersion !== 'number' ||
    typeof p.createdAt !== 'string'
  ) {
    return null;
  }
  return { id: p.id, caseId: p.caseId, caseVersion: p.caseVersion, createdAt: p.createdAt };
}

const OUTCOME_REASONS = ['noReturn', 'notCovered', 'handoff'];

/** The saved stop screen of a case body (`case.outcome`), or null when absent or not in the shape. */
export function toSavedOutcome(raw: unknown): SavedOutcome | null {
  const o = asObject(asObject(raw).outcome);
  if (typeof o.key !== 'string' || typeof o.reason !== 'string') return null;
  if (!OUTCOME_REASONS.includes(o.reason)) return null;
  return {
    key: o.key,
    reason: o.reason as SavedOutcome['reason'],
    questionKey: typeof o.questionKey === 'string' ? o.questionKey : null,
    packVersion: typeof o.packVersion === 'string' ? o.packVersion : null,
  };
}

function localizedOf(raw: unknown): Localized | null {
  const t = asObject(raw);
  return typeof t.bg === 'string' && typeof t.en === 'string' ? { bg: t.bg, en: t.en } : null;
}

export function toCase(raw: unknown): CaseSummary | null {
  const c = asObject(raw);
  if (
    typeof c.id !== 'string' ||
    typeof c.taxYear !== 'number' ||
    !isOneOf(CURRENCIES, c.currency) ||
    !isOneOf(CASE_STATUSES, c.status) ||
    typeof c.version !== 'number'
  ) {
    return null;
  }
  return {
    id: c.id,
    taxYear: c.taxYear,
    currency: c.currency,
    status: c.status,
    version: c.version,
    ...(typeof c.statusNote === 'string' ? { statusNote: c.statusNote } : {}),
    ...(typeof c.preparedBy === 'string' ? { preparedBy: c.preparedBy } : {}),
    ...(typeof c.preparedAt === 'string' ? { preparedAt: c.preparedAt } : {}),
    ...(typeof c.approvedAt === 'string' ? { approvedAt: c.approvedAt } : {}),
    ...correctionFieldsOf(c),
  };
}

/** PV20: the kind of the case, what a correction corrects, and when the return was marked filed. */
function correctionFieldsOf(c: Record<string, unknown>): Partial<CaseSummary> {
  return {
    ...(c.kind === 'corrective' ? { kind: 'corrective' as const } : {}),
    ...(typeof c.originalCaseId === 'string' ? { originalCaseId: c.originalCaseId } : {}),
    ...(typeof c.originalVersion === 'number' ? { originalVersion: c.originalVersion } : {}),
    ...(typeof c.filedAt === 'string' ? { filedAt: c.filedAt } : {}),
  };
}

export function missingEntries(raw: unknown): MissingEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is MissingEntry => typeof e?.key === 'string' && MISSING_KINDS.includes(e?.kind),
  );
}

/**
 * Details, what is missing, the review and the prepared PDF. The BFF calculates nothing: it reads
 * what filing-service and submission-service report and groups it.
 */
export class FinishService {
  constructor(
    private filing: FinishFilingClient,
    private submission: SubmissionClient,
  ) {}

  async details(p: Principal, caseId: string, reveal: boolean): Promise<Outcome<unknown>> {
    return passThrough(await attempt(() => this.filing.details(p.token, caseId, reveal)));
  }

  async putDetails(
    p: Principal,
    caseId: string,
    body: unknown,
    ifMatch: string | undefined,
  ): Promise<Outcome<unknown>> {
    return passThrough(await attempt(() => this.filing.putDetails(p.token, caseId, body, ifMatch)));
  }

  async missing(p: Principal, caseId: string): Promise<Outcome<unknown>> {
    const res = await attempt(() => this.filing.missing(p.token, caseId));
    if (!isSuccess(res)) return failureOf(res);
    const body = asObject(res.body);
    return ok({
      case: body.case,
      missing: missingEntries(body.missing).map((e) => ({
        kind: e.kind,
        key: e.key,
        reason: e.reason,
        target: targetOfMissing(e),
      })),
    });
  }

  async review(p: Principal, caseId: string): Promise<Outcome<ReturnType<typeof buildReview>>> {
    const [caseRes, compRes, missRes, listRes, docTypes] = await Promise.all([
      attempt(() => this.filing.getCase(p.token, caseId)),
      attempt(() => this.filing.computation(p.token, caseId)),
      attempt(() => this.filing.missing(p.token, caseId)),
      attempt(() => this.submission.list(p.token, caseId)),
      this.docTypes(p.token, caseId),
    ]);
    for (const res of [caseRes, compRes, missRes]) if (!isSuccess(res)) return failureOf(res);
    const theCase = toCase(caseRes.body);
    const comp = asObject(compRes.body);
    const computation = comp.computation as Computation | undefined;
    if (!theCase || !computation?.tax) return failureOf({ status: 502, body: undefined });
    const missBody = asObject(missRes.body);
    const missVersion = toCase(missBody.case)?.version ?? theCase.version;
    // all reads must describe one version; otherwise somebody changed the return meanwhile
    if (comp.caseVersion !== theCase.version || missVersion !== theCase.version) {
      return { ok: false, status: 409, code: 'case_changed' };
    }
    // the preparations list is a convenience: when it is down the review still opens
    // (preparing again is idempotent for the same version)
    const preparations = isSuccess(listRes)
      ? preparationList(asObject(listRes.body).preparations)
      : [];
    const outcome = toSavedOutcome(caseRes.body);
    return ok(
      buildReview({
        case: theCase,
        computation,
        missing: missingEntries(missBody.missing),
        preparations,
        docTypeById: docTypes,
        outcome,
        outcomeTitle:
          outcome?.reason === 'handoff' ? await this.outcomeTitle(p, caseId, outcome) : null,
      }),
    );
  }

  /** The title of a handoff outcome from the live interview step; a failure only means a generic line. */
  private async outcomeTitle(p: Principal, caseId: string, saved: SavedOutcome) {
    const res = await attempt(() => this.filing.interview(p.token, caseId));
    if (!isSuccess(res)) return null;
    const outcome = asObject(asObject(asObject(res.body).step).outcome);
    return outcome.key === saved.key ? localizedOf(outcome.title) : null;
  }

  /** The prepared PDF, after checking that the preparation belongs to this case. */
  async pdf(p: Principal, caseId: string, preparationId: string): Promise<Outcome<PdfResult>> {
    const res = await attempt(() => this.submission.get(p.token, preparationId));
    if (!isSuccess(res)) return failureOf(res);
    const raw = asObject(res.body);
    if (raw.caseId !== caseId) return { ok: false, status: 404, code: 'preparation_not_found' };
    let file;
    try {
      file = await this.submission.pdf(p.token, preparationId);
    } catch {
      return failureOf({ status: 502, body: undefined });
    }
    if (!('stream' in file)) return failureOf({ status: file.status, body: file.body });
    const year = typeof raw.taxYear === 'number' && Number.isInteger(raw.taxYear) ? raw.taxYear : 0;
    const filename = year > 0 ? `form-2001-${year}.pdf` : 'form-2001.pdf';
    return ok({ stream: file.stream, filename });
  }

  /** Document id to type, to name the tile behind an `item:` ref. Any problem gives an empty map. */
  private async docTypes(token: string, caseId: string): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), DOC_LOOKUP_MS);
    });
    const res = await Promise.race([
      attempt(() => this.filing.caseDocuments(token, caseId)),
      limit,
    ]);
    clearTimeout(timer);
    const list = res && isSuccess(res) ? asObject(res.body).documents : undefined;
    if (!Array.isArray(list)) return map;
    for (const d of list) {
      if (typeof d?.documentId === 'string' && typeof d?.docType === 'string') {
        map.set(d.documentId, d.docType);
      }
    }
    return map;
  }
}

export function preparationList(raw: unknown): Preparation[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(toPreparation).filter((p): p is Preparation => p !== null);
}
