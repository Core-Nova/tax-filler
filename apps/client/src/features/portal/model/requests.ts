/**
 * The checklist of a document request as its client sees it (AF09, `GET /api/portal/v1/requests`): the lines to
 * upload against, in the order the firm wrote them, and how many required lines have a file.
 */
export interface ChecklistLine {
  id: string;
  title: string;
  kind?: string;
  period?: string;
  note?: string;
  required: boolean;
  received: boolean;
}

export interface Checklist {
  id: string;
  clientId: string;
  title?: string;
  status: 'sent' | 'viewed' | 'partial' | 'complete';
  /** `return` for the request of a tax return (AF58); the list of those is the return's document list. */
  kind?: string;
  due?: string;
  progress: { received: number; required: number };
  lines: ChecklistLine[];
}

/** The lines still to upload (the client can still send a file for a line that has one, but is not asked to). */
export const missingLines = (checklist: Checklist): ChecklistLine[] =>
  checklist.lines.filter((line) => !line.received);

const rank = (c: Checklist) => (c.status === 'complete' ? 1 : 0);

/** Complete requests last, then the earliest due date first (those without a date after the dated ones). */
export function arranged(items: Checklist[]): Checklist[] {
  return [...items].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.due !== b.due)
      return a.due === undefined ? 1 : b.due === undefined ? -1 : a.due < b.due ? -1 : 1;
    return 0;
  });
}

/** The line text under a title: its period, then the note. */
export const lineDetail = (line: ChecklistLine): string =>
  [line.period, line.note].filter((part): part is string => !!part).join(' · ');
