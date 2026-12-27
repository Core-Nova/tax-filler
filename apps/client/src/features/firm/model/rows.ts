import type { RecordEnvelope, RecordType } from '@taxfiller/api-types';
import type { Language } from '../../../i18n/messages';
import { copyOrUndefined } from '../../../i18n/copy';
import { formatDate } from '../../../i18n/dates';

/** One line of a list: what a card row on the phone shows. */
export interface RecordRow {
  id: string;
  title: string;
  subtitle?: string;
  due?: string;
  statusLabel: string;
  tone: RecordEnvelope['status']['tone'];
}

const TITLE_KEYS = ['title', 'name', 'subject', 'number', 'displayName', 'fromAddress'];

function text(data: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === 'string' && value !== '') return value;
  }
  return undefined;
}

/**
 * The title of a record: its own `title` or `name`, else a short form of the id. With [lang], a title the system wrote
 * from codes (a job of a signed proposal: `vat_monthly 2026-12`) is said with the name of the service.
 */
export function titleOf(record: RecordEnvelope, lang?: Language): string {
  const title = text(record.data, TITLE_KEYS) ?? record.id.slice(0, 8);
  const service = text(record.data, ['serviceKey']);
  if (!lang || !service) return title;
  const period = text(record.data, ['period']);
  if (title !== [service, period].filter(Boolean).join(' ')) return title;
  const name = copyOrUndefined(lang, `firm.doctype.service.${service}`);
  return name ? [name, period].filter(Boolean).join(' · ') : title;
}

/** The second line of a row: the sender, the service by its name (a service of the firm's own by its key), or the kind of client in words. */
function secondLineOf(data: Record<string, unknown>, lang: Language): string | undefined {
  const sender = text(data, ['fromAddress']);
  if (sender) return sender;
  const service = text(data, ['serviceKey']);
  if (service) return copyOrUndefined(lang, `firm.doctype.service.${service}`) ?? service;
  const kind = text(data, ['entityKind', 'kind']);
  return kind ? copyOrUndefined(lang, `firm.rail.kind.${kind}`) : undefined;
}

/** The card row of a record: title, a second line, the due date and the status chip. */
export function rowOf(record: RecordEnvelope, lang: Language): RecordRow {
  const data = record.data;
  const title = titleOf(record, lang);
  const second = secondLineOf(data, lang);
  const due = text(data, ['due', 'dueDate', 'receivedAt']);
  const row: RecordRow = {
    id: record.id,
    title,
    statusLabel: record.status.label ?? record.status.key,
    tone: record.status.tone,
  };
  if (second && !title.startsWith(second)) row.subtitle = second;
  if (due) row.due = formatDate(due, lang);
  return row;
}

/** The record type a section of the client overview opens, when its rows can be opened. */
export const OVERVIEW_TYPES: Record<string, RecordType | undefined> = {
  group: 'clients',
  entities: 'entities',
  people: 'contacts',
  jobs: 'jobs',
  requests: 'requests',
  invoices: 'invoices',
};

/** The record type behind a planner item, or undefined. */
export const PLANNER_TYPES: Record<string, RecordType | undefined> = {
  job_due: 'jobs',
  deadline: 'deadlines',
  meeting: 'meetings',
  absence: 'absences',
};

/** The title of the record with this id in a list, or a short form of the id when it is not there. */
export function nameIn(records: RecordEnvelope[], id: string): string {
  const record = records.find((r) => r.id === id);
  return record ? titleOf(record) : id.slice(0, 8);
}
