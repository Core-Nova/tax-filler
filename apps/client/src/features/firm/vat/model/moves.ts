import type { FirmMe } from '@taxfiller/api-types';
import { can } from '../../model/more';
import type { PeriodStatus, VatPeriod } from './types';

type MoveKey = 'check' | 'back_to_open' | 'approve' | 'close' | 'file' | 'reopen';

interface Move {
  key: MoveKey;
  from: PeriodStatus[];
  to: PeriodStatus;
  /** The permission next to `accounting.write` that a member needs. */
  close: boolean;
}

/** The moves of a month as accounting-service has them; the service decides, this only explains what is not offered. */
const MOVES: Move[] = [
  { key: 'check', from: ['open'], to: 'checked', close: false },
  { key: 'approve', from: ['checked'], to: 'approved', close: true },
  { key: 'close', from: ['checked', 'approved'], to: 'closed', close: true },
  { key: 'file', from: ['closed'], to: 'filed', close: true },
  { key: 'back_to_open', from: ['checked', 'approved'], to: 'open', close: false },
  { key: 'reopen', from: ['closed', 'filed'], to: 'open', close: true },
];

/** Moves that go back: they ask first and are never the main button. */
const BACKWARDS: MoveKey[] = ['back_to_open', 'reopen'];

export interface OfferedMove {
  key: MoveKey;
  to: PeriodStatus;
  backwards: boolean;
  /** Why the member cannot do it now, or null when the service offers it to them. */
  blocked: 'write' | 'close' | 'self' | 'approval' | 'state' | null;
}

function reasonOf(move: Move, me: FirmMe, period: VatPeriod): OfferedMove['blocked'] {
  if (!can(me, 'accounting.write')) return 'write';
  if (move.close && !can(me, 'accounting.close')) return 'close';
  if (move.key === 'approve' && period.data.checked?.by === me.memberId) return 'self';
  if (move.key === 'close' && period.status.key === 'checked') return 'approval';
  return 'state';
}

/** The moves out of the month's state in the order of the work; one the service does not offer says why. */
export function offeredMoves(period: VatPeriod, me: FirmMe): OfferedMove[] {
  const offered = new Set(period.actions.map((a) => a.key));
  return MOVES.filter((m) => m.from.includes(period.status.key)).map((m) => ({
    key: m.key,
    to: m.to,
    backwards: BACKWARDS.includes(m.key),
    blocked: offered.has(m.key) ? null : reasonOf(m, me, period),
  }));
}

/** Entries and entered cells change only while the month is open. */
export const isEditable = (period: VatPeriod, me: FirmMe): boolean =>
  period.status.key === 'open' && can(me, 'accounting.write');

export type MoveInput = Record<string, string>;
export type MoveInputProblem = 'incomingNumber' | 'filedOn' | 'declarantId' | 'reason';

/** What is missing before a move with input can go (`day` is the parsed date, null when it is none). */
export function moveInputProblem(
  key: MoveKey,
  input: MoveInput,
  day: string | null,
  today: string,
): MoveInputProblem | null {
  if (key === 'file') {
    if (!input.incomingNumber?.trim()) return 'incomingNumber';
    return day === null || day > today ? 'filedOn' : null;
  }
  if (key === 'reopen') return input.reason?.trim() ? null : 'reason';
  if (key === 'close' && input.declarantId?.trim()) {
    return /^\d{10}$/.test(input.declarantId.trim()) ? null : 'declarantId';
  }
  return null;
}
