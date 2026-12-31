import type { BffFirmApi } from '@taxfiller/api-types';
import { ApiError } from '../../../api/client';

/**
 * The deletion of the firm or of one client group (V48, ADR 0007, flag `firm.data_erasure`): what the screen shows and
 * says. identity-service decides everything (partners only, the second confirmation, the waiting time, what stands
 * against it); nothing here grants anything. No word here names anti-money-laundering work for a client group.
 */
export type Erasure = BffFirmApi.components['schemas']['FirmErasure'];
type ErasureService = BffFirmApi.components['schemas']['FirmErasureService'];
export type ErasureRequestBody = BffFirmApi.components['schemas']['FirmErasureRequestBody'];
export type Handover = ErasureRequestBody['handover'];
type Reason = ErasureService['reasons'][number];
type Kept = ErasureService['kept'][number];

/** How often the list is read again while a deletion is under way, in milliseconds. */
export const ERASURE_POLL_MS = 30_000;

const ACTIVE: ReadonlySet<Erasure['status']> = new Set(['requested', 'waiting', 'started']);

export const isActive = (erasure: Erasure): boolean => ACTIVE.has(erasure.status);

/** The request the page is about: of this target (`null`: the whole firm), the one under way, else the newest. */
export function shownErasure(
  items: readonly Erasure[],
  clientId: string | null,
): Erasure | undefined {
  const mine = items.filter((item) => item.clientId === clientId);
  return mine.find(isActive) ?? mine[0];
}

/** A new request is offered when none is under way, and not for a client group that is already gone. */
export function mayAsk(shown: Erasure | undefined, clientId: string | null): boolean {
  if (!shown) return true;
  if (isActive(shown)) return false;
  return !(shown.status === 'completed' && clientId !== null);
}

/** A deletion of the whole firm that may take the workspace away at any moment. */
export function firmMayGo(items: readonly Erasure[] | undefined): boolean {
  return Boolean(
    items?.some((i) => i.clientId === null && (i.status === 'waiting' || i.status === 'started')),
  );
}

const squeeze = (text: string) => text.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

/** The typed name is the name of the firm or of the client group (spaces and capitals aside). */
export function nameMatches(typed: string, name: string | undefined): boolean {
  return Boolean(name) && squeeze(typed) === squeeze(name ?? '');
}

/**
 * The words for what stands against a deletion. For a client group both "records still to be kept" reasons read the
 * same, so the page never tells that there is an anti-money-laundering file.
 */
export function reasonKey(reason: Reason, clientId: string | null): string {
  const neutral =
    clientId !== null && reason === 'aml_retention_running' ? 'retention_running' : reason;
  return `firm.erasure.reason.${neutral}`;
}

/** What a service's state reads as; `missing` means no answer, or not yet done once the deletion started. */
export function serviceStateKey(service: ErasureService, status: Erasure['status']): string {
  if (service.state === 'missing' && status === 'started') return 'firm.erasure.state.notDone';
  return `firm.erasure.state.${service.state}`;
}

interface KeptLine {
  key: string;
  count: number;
  /** The latest day any service keeps this until; `null` when no day is set. */
  until: string | null;
}

function keptKey(reason: Kept['reason'], clientId: string | null): string {
  const neutral = clientId !== null && reason === 'aml_retention' ? 'records' : reason;
  return `firm.erasure.kept.${neutral}`;
}

/** The later of two days (`YYYY-MM-DD`); `null` is no day. */
function later(a: string | null, b: string | null): string | null {
  if (!a || !b) return a ?? b;
  return a > b ? a : b;
}

/** What stays after the deletion, one line per reason over all services. */
export function keptLines(erasure: Erasure): KeptLine[] {
  const lines = new Map<string, KeptLine>();
  for (const kept of erasure.services.flatMap((s) => s.kept)) {
    const key = keptKey(kept.reason, erasure.clientId);
    const before = lines.get(key) ?? { key, count: 0, until: null };
    lines.set(key, {
      key,
      count: before.count + kept.count,
      until: later(before.until, kept.until),
    });
  }
  return [...lines.values()];
}

/** The read was refused: off (404) or not a partner (403) hides the entry; anything else is a failure. */
export function erasureReadOutcome(e: unknown): 'hidden' | 'failed' {
  return e instanceof ApiError && (e.status === 404 || e.status === 403) ? 'hidden' : 'failed';
}

const KNOWN_REFUSALS = new Set([
  'erasure_pending',
  'second_partner_required',
  'confirmation_too_early',
  'erasure_state',
  'erasure_not_found',
  'not_found',
  'partner_only',
  'owner_in_person_required',
]);

/** Why a move was refused, as a copy key. `reauthentication_required` opens the password prompt instead. */
export function refusalKey(e: unknown): string {
  const code = e instanceof ApiError ? e.code : '';
  return KNOWN_REFUSALS.has(code) ? `firm.erasure.error.${code}` : 'firm.erasure.error.other';
}
