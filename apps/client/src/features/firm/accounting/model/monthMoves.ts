import type { FirmMe, RecordAction } from '@taxfiller/api-types';
import { can } from '../../model/more';

export type MonthStatus = 'open' | 'checked' | 'approved' | 'closed' | 'filed';
export type MoveKey = 'check' | 'back_to_open' | 'approve' | 'close' | 'file' | 'reopen';

/** A month that is checked, approved, closed and filed: a VAT month, a payroll month or a company's tax year. */
export interface MovableMonth {
  status: { key: MonthStatus };
  actions: RecordAction[];
  data: { checked?: { by: string } | null };
}

/** The permissions a month's moves need, by its workspace. */
export interface MonthPermissions {
  write: string;
  close: string;
}

interface Move {
  key: MoveKey;
  from: MonthStatus[];
  to: MonthStatus;
  /** Whether the member needs the closing permission as well. */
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
  to: MonthStatus;
  backwards: boolean;
  /** Why the member cannot do it now, or null when the service offers it to them. */
  blocked: 'write' | 'close' | 'self' | 'approval' | 'state' | null;
}

function reasonOf(
  move: Move,
  me: FirmMe,
  month: MovableMonth,
  permissions: MonthPermissions,
): OfferedMove['blocked'] {
  if (!can(me, permissions.write)) return 'write';
  if (move.close && !can(me, permissions.close)) return 'close';
  if (move.key === 'approve' && month.data.checked?.by === me.memberId) return 'self';
  if (move.key === 'close' && month.status.key === 'checked') return 'approval';
  return 'state';
}

/**
 * The moves out of the month's state in the order of the work; one the service does not offer says why. `without` are
 * the moves this kind of month does not have at all.
 */
export function movesOf(
  month: MovableMonth,
  me: FirmMe,
  permissions: MonthPermissions,
  without: MoveKey[] = [],
): OfferedMove[] {
  const offered = new Set(month.actions.map((a) => a.key));
  const own = MOVES.filter((m) => m.from.includes(month.status.key) && !without.includes(m.key));
  return own.map((m) => ({
    key: m.key,
    to: m.to,
    backwards: BACKWARDS.includes(m.key),
    blocked: offered.has(m.key) ? null : reasonOf(m, me, month, permissions),
  }));
}

/** What a month holds changes only while it is open. */
export const canEdit = (month: MovableMonth, me: FirmMe, permissions: MonthPermissions): boolean =>
  month.status.key === 'open' && can(me, permissions.write);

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
