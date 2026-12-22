import type { PortalTodo } from '../models/portal.js';

/** The ranks of the home, most urgent first (contract: `PortalHome`). */
const RANKS = [
  'overdue_payment',
  'approve',
  'poa',
  'request_item',
  'sign',
  // AF59: her questionnaire for the firm, after anything to sign and before invitations
  'questionnaire',
  'invitation',
  'pay',
  'meeting',
  // AF58: a document she said comes later; nothing to do before its day
  'document_later',
] as const;

type Rank = (typeof RANKS)[number];

/** The rank of a to-do: a payment is "overdue" when its status key says so. */
export function rankOf(todo: PortalTodo): Rank {
  if (todo.kind === 'pay') return todo.status?.key === 'overdue' ? 'overdue_payment' : 'pay';
  return todo.kind;
}

/** Earlier date first, no date last; ISO dates compare as text. */
function byDue(a: PortalTodo, b: PortalTodo): number {
  if (a.due === b.due) return 0;
  if (a.due === undefined) return 1;
  if (b.due === undefined) return -1;
  return a.due < b.due ? -1 : 1;
}

/**
 * The to-dos in the order the portal home shows them: by rank (an overdue payment, approvals, powers of attorney,
 * requested uploads, proposals to sign, the questionnaire (AF59), invitations, payments not yet due, meetings,
 * documents that come later (AF58)), then the earlier due date (none last), then id, so the same input always gives the
 * same list. The input is not changed.
 */
export function rankTodos(todos: readonly PortalTodo[]): PortalTodo[] {
  return [...todos].sort(
    (a, b) =>
      RANKS.indexOf(rankOf(a)) - RANKS.indexOf(rankOf(b)) ||
      byDue(a, b) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** The task to do first and the others waiting, in rank order. */
export function splitFirst(todos: readonly PortalTodo[]): {
  first?: PortalTodo;
  waiting: PortalTodo[];
} {
  const [first, ...waiting] = rankTodos(todos);
  return first ? { first, waiting } : { waiting };
}
