import type { NraLetterData, RecordEnvelope, TemplateData } from '@taxfiller/api-types';
import { daysUntil } from './registers';

export type DueState = 'overdue' | 'soon' | 'ok' | 'none';

export interface LetterRow {
  id: string;
  version: number;
  title: string;
  entityId: string | undefined;
  due: string | undefined;
  days: number | undefined;
  state: DueState;
  reference: string;
  via: string | undefined;
  ownerId: string | undefined;
  approvedBy: string | undefined;
  statusKey: string;
  statusLabel: string;
  /** Closed or filed letters are no longer due. */
  open: boolean;
  record: RecordEnvelope;
}

const DONE = ['filed', 'closed'];

/** A row of the NRA register; the due date counts only while the letter is not answered. */
export function letterRow(record: RecordEnvelope, today: string): LetterRow {
  const d = record.data as Partial<NraLetterData>;
  const open = !DONE.includes(record.status.key);
  const days = daysUntil(d.due, today);
  let state: DueState = 'none';
  if (days !== undefined && open) state = days < 0 ? 'overdue' : days <= 7 ? 'soon' : 'ok';
  return {
    id: record.id,
    version: record.version,
    title: d.title ?? record.id.slice(0, 8),
    entityId: d.entityId,
    due: d.due,
    days,
    state,
    reference: d.nraReference ?? '',
    via: d.receivedVia,
    ownerId: d.ownerId,
    approvedBy: d.partnerApprovedBy,
    statusKey: record.status.key,
    statusLabel: record.status.label ?? record.status.key,
    open,
    record,
  };
}

/** Open letters first by due date, then the answered ones. */
export function byUrgency(rows: LetterRow[]): LetterRow[] {
  return [...rows].sort(
    (a, b) => Number(b.open) - Number(a.open) || (a.due ?? '9999').localeCompare(b.due ?? '9999'),
  );
}

export interface LetterForm {
  entityId: string;
  title: string;
  due: string;
  via: 'email' | 'post' | 'portal';
  reference: string;
}

export function letterProblem(f: LetterForm): 'entity' | 'title' | 'due' | null {
  if (!f.entityId) return 'entity';
  if (f.title.trim() === '') return 'title';
  return /^\d{4}-\d{2}-\d{2}$/.test(f.due) ? null : 'due';
}

export function letterBody(f: LetterForm, clientId: string) {
  return {
    entityId: f.entityId,
    clientId,
    title: f.title.trim().slice(0, 200),
    due: f.due,
    receivedVia: f.via,
    ...(f.reference.trim() ? { nraReference: f.reference.trim().slice(0, 60) } : {}),
  };
}

export interface TemplateRow {
  id: string;
  name: string;
  category: string;
  kind: string;
  language: string | undefined;
  variables: string[];
  statusKey: string;
  statusLabel: string;
  record: RecordEnvelope;
}

export function templateRow(record: RecordEnvelope): TemplateRow {
  const d = record.data as Partial<TemplateData>;
  return {
    id: record.id,
    name: d.name ?? record.id.slice(0, 8),
    category: d.category ?? 'other',
    kind: d.kind ?? 'template',
    language: d.language,
    variables: d.variables ?? variablesOf(`${d.subject ?? ''} ${d.body ?? ''}`),
    statusKey: record.status.key,
    statusLabel: record.status.label ?? record.status.key,
    record,
  };
}

/** The `{{placeholders}}` of a text in order of first use. */
export function variablesOf(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/\{\{\s*([a-zA-Z][\w-]*)\s*\}\}/g)) {
    if (m[1] && !found.includes(m[1])) found.push(m[1]);
  }
  return found;
}

/** The library by category, categories in a fixed order and unknown ones last. */
export const TEMPLATE_CATEGORIES = [
  'mail',
  'request',
  'nra-letter',
  'proposal',
  'invoice',
] as const;

function categoryOrder(category: string): number {
  const i = (TEMPLATE_CATEGORIES as readonly string[]).indexOf(category);
  return i < 0 ? TEMPLATE_CATEGORIES.length : i;
}

export function groupTemplates(rows: TemplateRow[]): { category: string; rows: TemplateRow[] }[] {
  const cats = [...new Set(rows.map((r) => r.category))].sort(
    (a, b) => categoryOrder(a) - categoryOrder(b) || a.localeCompare(b),
  );
  return cats.map((category) => ({
    category,
    rows: rows.filter((r) => r.category === category).sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

export interface TemplateForm {
  category: string;
  name: string;
  subject: string;
  body: string;
  language: 'bg' | 'en';
}

export function templateProblem(f: TemplateForm): 'name' | 'body' | null {
  if (f.name.trim() === '') return 'name';
  return f.body.trim() === '' ? 'body' : null;
}

export function templateBody(f: TemplateForm) {
  return {
    kind: 'template' as const,
    category: f.category,
    name: f.name.trim().slice(0, 120),
    ...(f.subject.trim() ? { subject: f.subject.trim().slice(0, 300) } : {}),
    body: f.body.trim().slice(0, 20000),
    language: f.language,
  };
}
