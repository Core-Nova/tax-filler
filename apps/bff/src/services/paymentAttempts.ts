import type { BffFirmApi } from '@taxfiller/api-types';
import type { UpstreamResponse } from '../upstream.js';

/**
 * OP14: what the BFF relays of billing-service's payment attempts (`PaymentAttempt` in contracts/openapi/billing.yaml).
 * An attempt can be `requires_action` with the payment provider's page (`actionUrl`), come back `failed` at once with a
 * `failureReason`, or fail later with `authentication_failed`. Everything is passed on as sent except `actionUrl`: that
 * address goes to the client only when it is an https address (http on localhost in development) on a host of the
 * allow list from configuration, and only while the attempt waits for the customer's step. Otherwise the field is
 * dropped and the status is still shown. Amounts are never logged here. The type is what the portal receives
 * (`PaymentAttempt` in contracts/openapi/bff-firm.yaml, the same fields as billing's).
 */
export type PaymentAttempt = BffFirmApi.components['schemas']['PaymentAttempt'];

export interface ActionUrlPolicy {
  /** Host names (no scheme, no port) the customer's step may be on; empty drops every address. */
  hosts: readonly string[];
  /** Development only: `http` is accepted for localhost. */
  allowLocalHttp: boolean;
}

export const NO_ACTION_URLS: ActionUrlPolicy = { hosts: [], allowLocalHttp: false };

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The address when the policy lets it through, else undefined. */
export function safeActionUrl(value: unknown, policy: ActionUrlPolicy): string | undefined {
  if (typeof value !== 'string' || value.length > 2048) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.username !== '' || url.password !== '') return undefined;
  if (!policy.hosts.some((host) => host.toLowerCase() === url.hostname)) return undefined;
  if (url.protocol === 'https:') return url.toString();
  const local = policy.allowLocalHttp && LOCAL_HOSTS.has(url.hostname);
  return url.protocol === 'http:' && local ? url.toString() : undefined;
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One attempt with its `actionUrl` checked; a value that is no object is left as it is. */
export function relayAttempt(attempt: unknown, policy: ActionUrlPolicy): unknown {
  if (!isRow(attempt)) return attempt;
  const { actionUrl, ...rest } = attempt;
  const safe = attempt.status === 'requires_action' ? safeActionUrl(actionUrl, policy) : undefined;
  return safe === undefined ? rest : { ...rest, actionUrl: safe };
}

function relayList(body: unknown, policy: ActionUrlPolicy): unknown {
  if (!isRow(body) || !Array.isArray(body.items)) return body;
  return { ...body, items: body.items.map((item) => relayAttempt(item, policy)) };
}

const succeeded = (res: UpstreamResponse) => res.status >= 200 && res.status < 300;

/** The charge answer (202 with the attempt, whatever its status) with the address checked. */
export function relayChargeAnswer(
  res: UpstreamResponse,
  policy: ActionUrlPolicy,
): UpstreamResponse {
  return succeeded(res) ? { ...res, body: relayAttempt(res.body, policy) } : res;
}

/** The attempts of an invoice with every address checked. */
export function relayAttemptList(res: UpstreamResponse, policy: ActionUrlPolicy): UpstreamResponse {
  return succeeded(res) ? { ...res, body: relayList(res.body, policy) } : res;
}
