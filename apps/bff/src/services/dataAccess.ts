import type { DataAccessClient, DataAccessQuery } from '../clients/dataAccess.js';
import type { DataAccessEntry, DataAccessPage } from '../models/dataAccess.js';
import type { Outcome } from '../models/finish.js';
import { asObject, attempt, failureOf, isSuccess } from './upstreamOutcome.js';

const text = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : undefined;
const orNull = (v: unknown): string | null => text(v) ?? null;

/** One upstream item in the contract's shape, or null when it does not fit (dropped, never passed on as is). */
function entryOf(raw: unknown): DataAccessEntry | null {
  const e = asObject(raw);
  const actor = asObject(e.actor);
  const [decisionId, time, id] = [text(e.decisionId), text(e.time), text(actor.id)];
  const [service, permission, resourceType] = [
    text(e.service),
    text(e.permission),
    text(e.resourceType),
  ];
  if (!decisionId || !time || !id || !service || !permission || !resourceType) return null;
  if (e.result !== 'allow' && e.result !== 'deny') return null;
  return {
    decisionId,
    time,
    actor: { relationship: orNull(actor.relationship), bundle: orNull(actor.bundle), id },
    service,
    permission,
    resourceType,
    result: e.result,
  };
}

/** The page with only the fields the contract names: audit-service can add fields, the client sees none of them. */
function pageOf(body: unknown): DataAccessPage {
  const raw = asObject(body);
  const items = Array.isArray(raw.items) ? raw.items.map(entryOf) : [];
  return {
    items: items.filter((e): e is DataAccessEntry => e !== null),
    nextCursor: orNull(raw.nextCursor),
  };
}

/**
 * "Who saw my data": passed on to audit-service `GET /v1/audit/me` with the caller's own token. audit-service decides
 * (`audit.read.own`, owner in person); a delegated token is refused there. Nothing is logged.
 */
export class DataAccessService {
  constructor(private audit: DataAccessClient) {}

  async list(token: string, query: DataAccessQuery): Promise<Outcome<DataAccessPage>> {
    const res = await attempt(() => this.audit.list(token, query));
    if (!isSuccess(res)) return failureOf(res);
    return { ok: true, status: 200, value: pageOf(res.body) };
  }
}
