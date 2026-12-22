import { randomUUID } from 'node:crypto';
import type { RecordCall, RecordUpstream } from '../clients/records.js';
import { firmCaseOf, type FirmCase } from '../models/questionnaire.js';
import type { FirmService } from '../models/records.js';
import {
  holdsLine,
  payOf,
  refundOf,
  returnJobOf,
  returnJobView,
  returnRequestsOf,
  type PayView,
  type ReturnJob,
} from '../models/returnDocs.js';
import type { UpstreamResponse } from '../upstream.js';
import type { PortalCaller, PortalOutcome } from './portal.js';

export interface ReturnPortalOptions {
  timeoutMs: number;
  newKey?: () => string;
}

/** A line of a return's request and her move on it. */
export interface LineTarget {
  requestId: string;
  itemId: string;
}

export type LineMove = 'dont-have' | 'later' | 'reopen';

/** `PortalReturnView` of bff-firm.yaml: her return with the firm, after the firm prepared it. */
export interface PortalReturnView {
  clientId: string;
  caseId: string;
  taxYear: number;
  /** The case's status and version (`If-Match` of the approval). */
  status: string;
  version: number;
  currency: string | null;
  job: ReturnJob | null;
  /** filing-service's plain summary of the latest computation; null before the first one. */
  summary: Row | null;
  /** After filing, with tax to pay: the amount and the year's payment details. */
  pay: PayView | null;
  /** After filing, with a refund due: the amount and how it comes. */
  refund: { amount: string; currency: string; text: Record<string, string> | null } | null;
  /** Her own note of the day she paid; null without one. */
  paidOn: string | null;
  /** The parts that did not answer (`job`, `summary`, `payment`). */
  partial?: string[];
}

type Row = Record<string, unknown>;
type Found = { ok: true; value: FirmCase } | { ok: false; response: UpstreamResponse };

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const ok = (res: UpstreamResponse) => res.status >= 200 && res.status < 300;
const seg = encodeURIComponent;
const get = (path: string): Omit<RecordCall, 'timeoutMs'> => ({ method: 'GET', path, headers: {} });

/** A problem the BFF answers itself, in the shape `passThrough` relays unchanged. */
function ownProblem(status: number, code: string): UpstreamResponse {
  return {
    status,
    body: { type: `https://taxfiller.example/problems/${code}`, title: 'Not found', status, code },
  };
}

/** One part of the return view: its body, or `failed` when the service did not answer (a refusal is just "none"). */
type Part = { body: Row | undefined; failed: boolean };

/**
 * The return in the portal (AF58, AF60), every call with her own token: the return's document list and her moves on a
 * line (work-service decides, `If-Match` on the request), "Ask about this" (a chat message about the line), the plain
 * summary with the job and, after filing, what to pay or the refund (filing, work, tax-engine), her approval in person,
 * a question to the firm and her own "paid" note. Nothing she wrote is logged.
 */
export class ReturnPortalService {
  private readonly newKey: () => string;

  constructor(
    private readonly upstream: RecordUpstream,
    private readonly options: ReturnPortalOptions,
  ) {
    this.newKey = options.newKey ?? randomUUID;
  }

  private call(service: FirmService, token: string, call: Omit<RecordCall, 'timeoutMs'>) {
    return this.upstream.call(service, token, { ...call, timeoutMs: this.options.timeoutMs });
  }

  /** work-service's portal requests (her client groups, the lines with their AF58 fields). */
  requests(caller: PortalCaller): Promise<UpstreamResponse> {
    return this.call('work', caller.token, get('/v1/portal/requests'));
  }

  /** The return's requests of one client group (`kind: return`); work-service's refusal passes on. */
  async documents(
    caller: PortalCaller,
    clientId: string,
  ): Promise<PortalOutcome<{ items: Row[] }>> {
    const res = await this.requests(caller);
    if (!ok(res)) return { ok: false, response: res };
    return { ok: true, value: { items: returnRequestsOf(res.body, clientId) } };
  }

  /** Her move on one line: `dont-have` (with her note), `later` (until a day) or `reopen` (takes it back). */
  moveLine(
    caller: PortalCaller,
    target: LineTarget,
    move: { kind: LineMove; body?: Row | undefined; ifMatch?: string | undefined },
  ): Promise<UpstreamResponse> {
    return this.call('work', caller.token, {
      method: 'POST',
      path: `/v1/portal/requests/${seg(target.requestId)}/items/${seg(target.itemId)}/${move.kind}`,
      headers: move.ifMatch ? { 'if-match': move.ifMatch } : {},
      ...(move.body ? { body: move.body } : {}),
    });
  }

  /**
   * "Ask about this": a chat message to the firm about one line of her return's request (`about:
   * work:request_item:<itemId>`), into the chat of the request's client group. A line not in her requests is 404.
   */
  async ask(caller: PortalCaller, target: LineTarget, text: string): Promise<UpstreamResponse> {
    const res = await this.requests(caller);
    if (!ok(res)) return res;
    const items = isRow(res.body) && Array.isArray(res.body.items) ? res.body.items : [];
    const request = items
      .filter(isRow)
      .find((r) => r.id === target.requestId && holdsLine(r, target.itemId));
    if (!request || typeof request.clientId !== 'string') return ownProblem(404, 'not_found');
    return this.call('conversation', caller.token, {
      method: 'POST',
      path: '/v1/messages',
      headers: { 'idempotency-key': this.newKey() },
      body: {
        clientId: request.clientId,
        body: text,
        about: `work:request_item:${target.itemId}`,
      },
    });
  }

  /** Her firm case of the client group (the year's, else the newest); 404 `return_not_found` without one. */
  async herCase(caller: PortalCaller, clientId: string, year?: number): Promise<Found> {
    const res = await this.call('filing', caller.token, get('/v1/cases'));
    if (!ok(res)) return { ok: false, response: res };
    const found = firmCaseOf(res.body, { firmId: caller.claims.firmId, clientId, year });
    return found
      ? { ok: true, value: found }
      : { ok: false, response: ownProblem(404, 'return_not_found') };
  }

  /** The job of her case from work-service (`GET /v1/portal/returns`); undefined without one. */
  async job(caller: PortalCaller, clientId: string, found: FirmCase): Promise<Part> {
    const part = await this.part('work', caller, `/v1/portal/returns?client=${seg(clientId)}`);
    const job = part.body ? returnJobOf(part.body, found.id, found.taxYear) : undefined;
    return { body: job, failed: part.failed };
  }

  /** filing-service's plain summary of the latest computation (404 before the first one: none). */
  summary(caller: PortalCaller, found: FirmCase): Promise<Part> {
    return this.part('filing', caller, `/v1/cases/${seg(found.id)}/summary`);
  }

  /** The return of one client group: summary, job and, after filing, the payment or the refund. */
  async view(
    caller: PortalCaller,
    clientId: string,
    year?: number,
  ): Promise<PortalOutcome<PortalReturnView>> {
    const found = await this.herCase(caller, clientId, year);
    if (!found.ok) return found;
    const [job, summary] = await Promise.all([
      this.job(caller, clientId, found.value),
      this.summary(caller, found.value),
    ]);
    const jobView = job.body ? returnJobView(job.body) : null;
    const filed = jobView?.status === 'filed' && summary.body !== undefined;
    const payment = filed
      ? await this.payment(caller, found.value)
      : { body: undefined, failed: false };
    const partial = [
      ...(job.failed ? ['job'] : []),
      ...(summary.failed ? ['summary'] : []),
      ...(payment.failed ? ['payment'] : []),
    ];
    const view = viewOf(clientId, found.value, { job: jobView, summary: summary.body, payment });
    if (partial.length > 0) view.partial = partial;
    return { ok: true, value: view };
  }

  /** Her approval in person: filing's transition to `approved` with `If-Match` (403 `owner_in_person_required`). */
  async approve(
    caller: PortalCaller,
    target: { clientId: string; year?: number | undefined; ifMatch?: string | undefined },
  ): Promise<UpstreamResponse> {
    const found = await this.herCase(caller, target.clientId, target.year);
    if (!found.ok) return found.response;
    return this.call('filing', caller.token, {
      method: 'POST',
      path: `/v1/cases/${seg(found.value.id)}/transitions`,
      headers: target.ifMatch ? { 'if-match': target.ifMatch } : {},
      body: { to: 'approved' },
    });
  }

  /**
   * Her question about the return: a chat message to the firm (the chat of the client group, opened on first use) and,
   * while the firm's approval waits for her, its answer `question` so the job shows the query.
   */
  async question(
    caller: PortalCaller,
    target: { clientId: string; year?: number | undefined },
    text: string,
  ): Promise<UpstreamResponse> {
    const found = await this.herCase(caller, target.clientId, target.year);
    if (!found.ok) return found.response;
    const job = await this.job(caller, target.clientId, found.value);
    const approvalId = job.body ? returnJobView(job.body).approvalId : null;
    if (approvalId) {
      const answered = await this.call('work', caller.token, {
        method: 'POST',
        path: `/v1/approvals/${seg(approvalId)}/answer`,
        headers: {},
        body: { answer: 'question', comment: text },
      });
      if (!ok(answered)) return answered;
    }
    return this.call('conversation', caller.token, {
      method: 'POST',
      path: '/v1/messages',
      headers: { 'idempotency-key': this.newKey() },
      body: { clientId: target.clientId, body: text },
    });
  }

  /** Her own note of the day she paid (filing `POST /v1/cases/{id}/paid-note`): not a payment, nothing checks it. */
  async paid(
    caller: PortalCaller,
    target: { clientId: string; year?: number | undefined },
    paidOn: string,
  ): Promise<UpstreamResponse> {
    const found = await this.herCase(caller, target.clientId, target.year);
    if (!found.ok) return found.response;
    return this.call('filing', caller.token, {
      method: 'POST',
      path: `/v1/cases/${seg(found.value.id)}/paid-note`,
      headers: {},
      body: { paidOn },
    });
  }

  /** tax-engine's payment details of the year (flag `portal.return_summary` there); none without a country. */
  private payment(caller: PortalCaller, found: FirmCase): Promise<Part> {
    if (!found.country) return Promise.resolve({ body: undefined, failed: false });
    return this.part(
      'taxengine',
      caller,
      `/v1/${seg(found.country)}/${String(found.taxYear)}/payment`,
    );
  }

  private async part(service: FirmService, caller: PortalCaller, path: string): Promise<Part> {
    try {
      const res = await this.call(service, caller.token, get(path));
      if (ok(res) && isRow(res.body)) return { body: res.body, failed: false };
      return { body: undefined, failed: res.status >= 500 || res.status === 401 };
    } catch {
      return { body: undefined, failed: true };
    }
  }
}

function viewOf(
  clientId: string,
  found: FirmCase,
  parts: { job: ReturnJob | null; summary: Row | undefined; payment: Part },
): PortalReturnView {
  const { job, summary, payment } = parts;
  const filed = job?.status === 'filed' && summary !== undefined;
  return {
    clientId,
    caseId: found.id,
    taxYear: found.taxYear,
    status: found.status,
    version: found.version,
    currency: found.currency,
    job,
    summary: summary ?? null,
    pay: filed ? (payOf(summary, payment.body) ?? null) : null,
    refund: filed ? (refundOf(summary, payment.body) ?? null) : null,
    paidOn: summary && typeof summary.paidOn === 'string' ? summary.paidOn : null,
  };
}
