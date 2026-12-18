/**
 * The hand-back summary of a member who is back from an absence (AF05): what the cover took of their tasks
 * (work-service) and of their inbox (conversation-service), as ids and counts. Each service answers for its own part;
 * one that does not answer is listed in `partial` and the rest is still shown. Both off (flag `firm.absence_cover`) or
 * no recent absence: `summary` is null.
 */
export interface HandBackSummary {
  from: string;
  to: string;
  coverId: string | null;
  taskIds: string[];
  tasksDone: number;
  tasksOpen: number;
  triageItemIds: string[];
  threadIds: string[];
  itemsDone: number;
  itemsOpen: number;
}

export interface HandBackView {
  summary: HandBackSummary | null;
  /** The services (`work`, `conversation`) that did not answer; their counts are zero in the summary. */
  partial: string[];
}

/** One service's answer: its `summary` object when it has one, `null` when it has none, `undefined` when it failed. */
export type PartSummary = Record<string, unknown> | null | undefined;

const ids = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
const count = (value: unknown): number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

/** The `summary` of a 200 answer of `GET /v1/hand-back`; a 404 (service or flag off) is none, any other answer a failure. */
export function partOf(status: number, body: unknown): PartSummary {
  if (status === 404) return null;
  if (status !== 200 || typeof body !== 'object' || body === null) return undefined;
  const summary = (body as { summary?: unknown }).summary;
  return typeof summary === 'object' && summary !== null
    ? (summary as Record<string, unknown>)
    : null;
}

/** Joins the two services' parts into one summary; the dates and the cover come from the first part that has them. */
export function handBackView(work: PartSummary, conversation: PartSummary): HandBackView {
  const partial = [
    work === undefined ? 'work' : '',
    conversation === undefined ? 'conversation' : '',
  ].filter(Boolean);
  const first = work ?? conversation;
  const from = text(first?.from);
  const to = text(first?.to);
  if (!first || !from || !to) return { summary: null, partial };
  return {
    summary: {
      from,
      to,
      coverId: text(first.coverId) ?? null,
      taskIds: ids(work?.taskIds),
      tasksDone: count(work?.tasksDone),
      tasksOpen: count(work?.tasksOpen),
      triageItemIds: ids(conversation?.triageItemIds),
      threadIds: ids(conversation?.threadIds),
      itemsDone: count(conversation?.itemsDone),
      itemsOpen: count(conversation?.itemsOpen),
    },
    partial,
  };
}
