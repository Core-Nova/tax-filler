import type { RecordEnvelope } from '@taxfiller/api-types';

/** The firm-file kinds a line can be filed as (document-service's kinds), in the order of the picker. */
export const LINE_KINDS = [
  'bank_statements',
  'sales_invoices',
  'purchase_invoices',
  'payroll',
  'contracts',
  'nra_letters',
  'filings',
  'other',
] as const;
export type LineKind = (typeof LINE_KINDS)[number];

/** One line as typed in the form. */
export interface LineForm {
  kind: LineKind;
  title: string;
  period: string;
  note: string;
  required: boolean;
  /** The type of document picked for the line (TX21); it gives the line its title and folder. */
  docType?: string;
}

export interface RequestForm {
  title: string;
  lines: LineForm[];
}

export const emptyLine = (period = ''): LineForm => ({
  kind: 'bank_statements',
  title: '',
  period,
  note: '',
  required: true,
});

export const emptyRequest = (period = ''): RequestForm => ({
  title: '',
  lines: [emptyLine(period)],
});

/** A picked type as the line that asks for it: its name, for the client to read, and the folder the file will land in. */
export function lineOfType(
  type: { docType: string; kinds: readonly string[] },
  title: string,
): Pick<LineForm, 'docType' | 'kind' | 'title'> {
  const kind = LINE_KINDS.find((k) => k === type.kinds[0]) ?? 'other';
  return { docType: type.docType, kind, title };
}

/** The job's period (`2026-11`) when it is a month: what a new line is about. */
export const monthOf = (period: unknown): string =>
  typeof period === 'string' && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(period) ? period : '';

const PERIOD = /^[0-9]{4}(-(0[1-9]|1[0-2]|Q[1-4]))?$/;

/** What is wrong with the form (the first problem), or null when it can be sent. */
export function problemOf(
  form: RequestForm,
): 'no_lines' | 'validation_failed' | 'no_required_line' | null {
  if (form.lines.length === 0) return 'no_lines';
  if (
    form.lines.some(
      (l) => l.title.trim() === '' || (l.period.trim() !== '' && !PERIOD.test(l.period.trim())),
    )
  )
    return 'validation_failed';
  if (!form.lines.some((l) => l.required)) return 'no_required_line';
  return null;
}

/** The body of `POST /api/firm/v1/requests` for a job: the job's client group, entity and the lines. */
export function bodyOf(
  form: RequestForm,
  job: { id: string; clientId: string; entityId?: string },
) {
  return {
    title: form.title.trim() || undefined,
    clientId: job.clientId,
    entityIds: job.entityId ? [job.entityId] : undefined,
    jobId: job.id,
    channels: ['portal', 'email'],
    items: form.lines.map((l) => ({
      title: l.title.trim(),
      kind: l.kind,
      period: l.period.trim() || undefined,
      note: l.note.trim() || undefined,
      required: l.required ? undefined : false,
    })),
  };
}

export interface LineView {
  id: string;
  title: string;
  kind?: string;
  period?: string;
  required: boolean;
  received: boolean;
  /** AF58: the line's state (`needed`, `sent`, `dont_have`, ...), her note and day, the firm's reason for sending a file back. */
  state?: string;
  stateNote?: string;
  availableFrom?: string;
  rejectReason?: { code: string; note?: string };
}

export interface RequestView {
  id: string;
  title: string;
  status: string;
  statusLabel: string;
  lines: LineView[];
  received: number;
  required: number;
  sentOn?: string;
  lastReminderOn?: string;
  open: boolean;
  /** The record version, for `If-Match` on the line actions. */
  version: number;
}

const OPEN = new Set(['sent', 'viewed', 'partial']);

/** A request record as the card shows it; lines without an id (never, from the service) are left out. */
export function requestView(record: RecordEnvelope): RequestView {
  const data = record.data as Record<string, unknown>;
  const items = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
  const lines: LineView[] = items
    .filter((i) => typeof i.id === 'string')
    .map((i) => {
      const line: LineView = {
        id: i.id as string,
        title: String(i.title ?? ''),
        required: i.required !== false,
        received: i.received === true,
      };
      if (typeof i.kind === 'string') line.kind = i.kind;
      if (typeof i.period === 'string') line.period = i.period;
      if (typeof i.state === 'string') line.state = i.state;
      if (typeof i.stateNote === 'string') line.stateNote = i.stateNote;
      if (typeof i.availableFrom === 'string') line.availableFrom = i.availableFrom;
      const reject = i.rejectReason as { code?: unknown; note?: unknown } | undefined;
      if (reject && typeof reject.code === 'string') {
        line.rejectReason = { code: reject.code };
        if (typeof reject.note === 'string') line.rejectReason.note = reject.note;
      }
      return line;
    });
  const required = lines.filter((l) => l.required);
  const view: RequestView = {
    id: record.id,
    title: typeof data.title === 'string' ? data.title : '',
    status: record.status.key,
    statusLabel: record.status.label ?? record.status.key,
    lines,
    received: required.filter((l) => l.received).length,
    required: required.length,
    open: OPEN.has(record.status.key),
    version: record.version,
  };
  if (typeof data.sentOn === 'string') view.sentOn = data.sentOn;
  if (typeof data.lastReminderOn === 'string') view.lastReminderOn = data.lastReminderOn;
  return view;
}

/** The requests made for [jobId], newest first as the list gives them (the list has no filter for a job). */
export const requestsOfJob = (records: RecordEnvelope[], jobId: string): RequestView[] =>
  records
    .filter((r) => (r.data as { jobId?: unknown }).jobId === jobId && r.status.key !== 'cancelled')
    .map(requestView);
