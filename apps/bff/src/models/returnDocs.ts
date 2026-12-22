/**
 * The return's document list and the return itself in the portal (AF58, AF60): pure helpers over work-service's portal
 * requests and returns, filing-service's plain summary and tax-engine's payment details. Money stays a decimal string in
 * the year's currency; no yearly rule lives here (the rule pack and the case decide every amount and date).
 */
import type { PortalTodo } from './portal.js';
import type { Language } from './records.js';

export const RETURN_DOCUMENTS_FLAG = 'portal.return_documents';
export const RETURN_SUMMARY_FLAG = 'portal.return_summary';

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rowsOf = (value: unknown): Row[] => (Array.isArray(value) ? value.filter(isRow) : []);
const itemsOf = (body: unknown): Row[] => (isRow(body) ? rowsOf(body.items) : []);

/** Line states a portal contact still has to act on (upload); `rejected` is open again for a new file. */
const OPEN_STATES = new Set(['needed', 'rejected']);
/** Line states that need nothing more from anyone. */
const SETTLED_STATES = new Set(['accepted', 'dont_have', 'withdrawn']);

/** The state of a line; a line from before AF58 reads as `sent` with its file in, else `needed` (work.yaml). */
function lineState(line: Row): string {
  if (typeof line.state === 'string') return line.state;
  return line.received === true ? 'sent' : 'needed';
}

/** The return's requests (`kind: return`) of one client group, newest first as work-service lists them. */
export function returnRequestsOf(body: unknown, clientId: string): Row[] {
  return itemsOf(body).filter((r) => r.kind === 'return' && r.clientId === clientId);
}

/** The return's request of her case, else the newest return request of the group. */
export function returnRequestOf(body: unknown, clientId: string, caseId?: string): Row | undefined {
  const requests = returnRequestsOf(body, clientId);
  return requests.find((r) => caseId !== undefined && r.caseId === caseId) ?? requests[0];
}

/** Whether a request holds this line (her moves on a line of another request are refused before any call). */
export function holdsLine(request: Row, itemId: string): boolean {
  return rowsOf(request.lines).some((l) => l.id === itemId);
}

export type DocumentStepState = 'current' | 'waiting' | 'done';

/** `current` while a required line waits for her, `done` when every required line is settled, else `waiting`. */
export function documentStep(request: Row | undefined): DocumentStepState {
  if (!request) return 'waiting';
  const required = rowsOf(request.lines).filter((l) => l.required !== false);
  const states = required.map(lineState);
  if (states.some((s) => OPEN_STATES.has(s))) return 'current';
  return states.every((s) => SETTLED_STATES.has(s)) ? 'done' : 'waiting';
}

/**
 * Her document to-dos: a required line to upload (`request_item`, a rejected one too) and a line she said comes later
 * (`document_later`, due on the day it is available). Lines she does not have, sent, accepted or withdrawn ask nothing.
 */
export function documentTodos(request: Row | undefined): PortalTodo[] {
  if (!request || typeof request.id !== 'string') return [];
  const requestId = request.id;
  const todos: PortalTodo[] = [];
  for (const line of rowsOf(request.lines)) {
    if (typeof line.id !== 'string' || line.required === false) continue;
    const todo = lineTodo(requestId, line, lineState(line), request.due);
    if (todo) todos.push(todo);
  }
  return todos;
}

function lineTodo(
  requestId: string,
  line: Row,
  state: string,
  due: unknown,
): PortalTodo | undefined {
  const title = typeof line.title === 'string' ? line.title : '';
  const base = { id: requestId, itemId: line.id as string, title, actions: [] };
  if (OPEN_STATES.has(state)) {
    return typeof due === 'string'
      ? { kind: 'request_item', ...base, due }
      : { kind: 'request_item', ...base };
  }
  if (state !== 'not_available_yet') return undefined;
  const from = line.availableFrom;
  return typeof from === 'string'
    ? { kind: 'document_later', ...base, due: from }
    : { kind: 'document_later', ...base };
}

/** The job of her case from work-service's portal returns (`caseId`), else the newest of the year. */
export function returnJobOf(body: unknown, caseId: string, year: number): Row | undefined {
  const items = itemsOf(body);
  return items.find((r) => r.caseId === caseId) ?? items.find((r) => r.year === year);
}

/** `ReturnJob` of bff-firm.yaml: the client-visible job of her return. */
export interface ReturnJob {
  status: string;
  due: string | null;
  nraNumber: string | null;
  filedAt: string | null;
  approvalId: string | null;
  holds: string[];
}

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

export function returnJobView(job: Row): ReturnJob {
  return {
    status: typeof job.status === 'string' ? job.status : 'preparing',
    due: textOrNull(job.due),
    nraNumber: textOrNull(job.nraNumber),
    filedAt: textOrNull(job.filedAt),
    approvalId: textOrNull(job.approvalId),
    holds: Array.isArray(job.holds)
      ? job.holds.filter((h): h is string => typeof h === 'string')
      : [],
  };
}

/** What she pays after filing: the amount of the result and the year's payment details from the rule pack. */
export interface PayView {
  amount: string;
  currency: string;
  due: string;
  payee: Record<string, string>;
  iban: string;
  paymentCode: string;
  discount: unknown;
  /** true: the rule pack's values are not checked against the primary source yet. */
  verify: boolean;
}

/** The pay block, when the result is `to_pay` and the payment details were read; undefined otherwise. */
export function payOf(summary: Row, payment: unknown): PayView | undefined {
  const result = isRow(summary.result) ? summary.result : {};
  if (result.kind !== 'to_pay' || typeof result.amount !== 'string') return undefined;
  const annual = isRow(payment) && isRow(payment.annualReturn) ? payment.annualReturn : undefined;
  if (!annual || typeof annual.iban !== 'string' || typeof annual.due !== 'string')
    return undefined;
  return {
    amount: result.amount,
    currency: typeof summary.currency === 'string' ? summary.currency : '',
    due: annual.due,
    payee: isRow(annual.payee) ? (annual.payee as Record<string, string>) : {},
    iban: annual.iban,
    paymentCode: typeof annual.paymentCode === 'string' ? annual.paymentCode : '',
    discount: annual.discount ?? null,
    verify: annual.verify !== false,
  };
}

/** The refund block, when the result is `refund`: the amount and the rule pack's words on how it comes. */
export function refundOf(
  summary: Row,
  payment: unknown,
): { amount: string; currency: string; text: Record<string, string> | null } | undefined {
  const result = isRow(summary.result) ? summary.result : {};
  if (result.kind !== 'refund' || typeof result.amount !== 'string') return undefined;
  const annual = isRow(payment) && isRow(payment.annualReturn) ? payment.annualReturn : {};
  return {
    amount: result.amount,
    currency: typeof summary.currency === 'string' ? summary.currency : '',
    text: isRow(annual.refundText) ? (annual.refundText as Record<string, string>) : null,
  };
}

const APPROVE_TITLE: Record<Language, string> = {
  bg: 'Одобрете декларацията',
  en: 'Approve your return',
};

/** The approval to-do while the return waits for her (`awaiting_approval`). */
export function approveTodo(caseId: string, job: ReturnJob, language: Language): PortalTodo[] {
  if (job.status !== 'awaiting_approval') return [];
  const todo: PortalTodo = { kind: 'approve', id: caseId, title: APPROVE_TITLE[language] };
  if (job.due) todo.due = job.due;
  return [todo];
}

export type ReturnStepState = 'waiting' | 'current' | 'done';

/** The return step from the job: waiting for her approval is `current`, filed is `done`, anything else `waiting`. */
export function returnStep(job: ReturnJob | undefined): ReturnStepState {
  if (job?.status === 'filed') return 'done';
  return job?.status === 'awaiting_approval' ? 'current' : 'waiting';
}

/**
 * The payment step: `todo` before filing; after it `current` while tax is to pay and she has noted no payment, else
 * `done` (paid, a refund or nothing to pay).
 */
export function paymentStep(
  job: ReturnJob | undefined,
  summary: Row | undefined,
): 'todo' | 'current' | 'done' {
  if (job?.status !== 'filed' || !summary) return 'todo';
  const result = isRow(summary.result) ? summary.result : {};
  if (result.kind !== 'to_pay') return 'done';
  return typeof summary.paidOn === 'string' ? 'done' : 'current';
}
