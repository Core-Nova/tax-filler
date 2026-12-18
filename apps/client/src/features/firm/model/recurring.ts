import type { BffFirmApi, PenaltyRule, RecordEnvelope, WorkApi } from '@taxfiller/api-types';
import { localText } from '../../../interview/logic';

/** What a generation made (AF08): `POST /api/firm/v1/job-templates/generate`. */
export type RecurringGenerateResult =
  BffFirmApi.components['schemas']['FirmRecurringGenerateResult'];
/** The `data` of a job template record (work-service `JobTemplateData`). */
export type JobTemplateData = WorkApi.components['schemas']['JobTemplateData'];

export const RECURRENCES = ['monthly', 'quarterly', 'yearly'] as const;
export type RecurrenceKey = (typeof RECURRENCES)[number];

/** Where a template's due dates come from: the rule pack's compliance calendar, or the firm's own days. */
export type DueSource = 'rule' | 'days';

/** The editor's form: numbers and lists as the person types them. */
export interface TemplateForm {
  name: string;
  serviceKey: string;
  recurrence: RecurrenceKey;
  dueSource: DueSource;
  dueRule: string;
  dueDays: string;
  leadDays: string;
  /** One checklist step per line. */
  checklist: string;
  /** One task per line: `title`, or `title | -3` for a due date three days before the job's. */
  tasks: string;
}

export type TemplateProblem =
  'name' | 'serviceKey' | 'dueRule' | 'dueDays' | 'leadDays' | 'checklist' | 'tasks';

export const EMPTY_FORM: TemplateForm = {
  name: '',
  serviceKey: '',
  recurrence: 'monthly',
  dueSource: 'rule',
  dueRule: '',
  dueDays: '',
  leadDays: '45',
  checklist: '',
  tasks: '',
};

const SERVICE_KEY = /^[a-z][a-z0-9_-]{0,39}$/;
const PERIODS: Record<RecurrenceKey, RegExp> = {
  monthly: /^\d{4}-(0[1-9]|1[0-2])$/,
  quarterly: /^\d{4}-Q[1-4]$/,
  yearly: /^\d{4}$/,
};
const MAX_LINES = 50;
const MAX_TEXT = 200;

const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');

/** A whole number in `min..max` typed by the person, else null. */
function wholeIn(text: string, min: number, max: number): number | null {
  if (!/^-?\d+$/.test(text.trim())) return null;
  const n = Number(text.trim());
  return n >= min && n <= max ? n : null;
}

interface TaskLine {
  title: string;
  dueOffsetDays?: number;
}

/** `title` or `title | -3`; null when the offset is not a whole number of days within a year. */
function taskOf(line: string): TaskLine | null {
  const [title = '', offset] = line.split('|').map((p) => p.trim());
  if (title === '' || title.length > MAX_TEXT) return null;
  if (offset === undefined || offset === '') return { title };
  const days = wholeIn(offset, -366, 366);
  return days === null ? null : { title, dueOffsetDays: days };
}

/** The first thing the form still lacks, in the order the fields are shown, or null. */
export function templateProblem(form: TemplateForm): TemplateProblem | null {
  if (form.name.trim() === '' || form.name.trim().length > 120) return 'name';
  if (!SERVICE_KEY.test(form.serviceKey.trim())) return 'serviceKey';
  if (form.dueSource === 'rule' && form.dueRule === '') return 'dueRule';
  if (form.dueSource === 'days' && wholeIn(form.dueDays, 0, 366) === null) return 'dueDays';
  if (wholeIn(form.leadDays, 1, 366) === null) return 'leadDays';
  const steps = lines(form.checklist);
  const unique = new Set(steps);
  if (
    steps.length > MAX_LINES ||
    unique.size !== steps.length ||
    steps.some((s) => s.length > MAX_TEXT)
  ) {
    return 'checklist';
  }
  const tasks = lines(form.tasks);
  if (tasks.length > MAX_LINES || tasks.some((t) => taskOf(t) === null)) return 'tasks';
  return null;
}

/**
 * The record `data` of a valid form. The other due source is sent as null, so an edit (merge patch) clears it and the
 * server's "exactly one" check holds.
 */
export function templateBody(form: TemplateForm): Record<string, unknown> {
  const byRule = form.dueSource === 'rule';
  return {
    name: form.name.trim(),
    serviceKey: form.serviceKey.trim(),
    recurrence: form.recurrence,
    dueRule: byRule ? form.dueRule : null,
    dueDaysAfterPeriod: byRule ? null : wholeIn(form.dueDays, 0, 366),
    leadDays: wholeIn(form.leadDays, 1, 366),
    checklist: lines(form.checklist),
    tasks: lines(form.tasks).map((t) => taskOf(t)),
  };
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const numberText = (value: unknown) => (typeof value === 'number' ? String(value) : '');

/** The form of a saved template, for editing. */
export function formOf(record: RecordEnvelope): TemplateForm {
  const d = record.data as Partial<JobTemplateData>;
  const recurrence = RECURRENCES.find((r) => r === d.recurrence) ?? 'monthly';
  const tasks = (d.tasks ?? []).map((t) =>
    t.dueOffsetDays === undefined ? t.title : `${t.title} | ${t.dueOffsetDays}`,
  );
  return {
    name: text(d.name),
    serviceKey: text(d.serviceKey),
    recurrence,
    dueSource: d.dueRule ? 'rule' : 'days',
    dueRule: text(d.dueRule),
    dueDays: numberText(d.dueDaysAfterPeriod),
    leadDays: numberText(d.leadDays) || EMPTY_FORM.leadDays,
    checklist: (d.checklist ?? []).join('\n'),
    tasks: tasks.join('\n'),
  };
}

/** One row of the template list. */
export interface TemplateRow {
  id: string;
  name: string;
  serviceKey: string;
  recurrence: RecurrenceKey;
  /** The rule key, or null when the firm's own days decide. */
  dueRule: string | null;
  dueDays: number | null;
  leadDays: number;
  steps: number;
  tasks: number;
  paused: boolean;
}

export function templateRow(record: RecordEnvelope): TemplateRow {
  const d = record.data as Partial<JobTemplateData>;
  return {
    id: record.id,
    name: text(d.name),
    serviceKey: text(d.serviceKey),
    recurrence: RECURRENCES.find((r) => r === d.recurrence) ?? 'monthly',
    dueRule: d.dueRule ?? null,
    dueDays: d.dueDaysAfterPeriod ?? null,
    leadDays: d.leadDays ?? 45,
    steps: d.checklist?.length ?? 0,
    tasks: d.tasks?.length ?? 0,
    paused: record.status.key === 'paused',
  };
}

export interface RuleChoice {
  value: string;
  label: string;
}

/**
 * The compliance-calendar rules of a rule pack year whose periods fit [recurrence], once each, with the pack's title
 * (dates and rules come from the pack, `[verify]` there; nothing is listed here by hand).
 */
export function ruleChoices(
  rules: PenaltyRule[],
  recurrence: RecurrenceKey,
  lang: 'bg' | 'en',
): RuleChoice[] {
  const seen = new Map<string, RuleChoice>();
  for (const rule of rules) {
    if (seen.has(rule.ruleKey) || !PERIODS[recurrence].test(rule.period)) continue;
    seen.set(rule.ruleKey, {
      value: rule.ruleKey,
      label: localText(rule.title, lang) || rule.ruleKey,
    });
  }
  return [...seen.values()];
}
