import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';

/**
 * The automation rule editor of Settings → Automations: the form, its checks and the body sent to work-service's
 * `/v1/automations` (through the BFF's record routes). The rule language is the service's (work-service SKILL.md,
 * "Automations"); the client offers its closed lists and checks only shapes, the service checks again.
 */

/** The events a rule may wait for (work-service `AutomationRules.TRIGGERS`). */
export const RULE_EVENTS = [
  'job.status_changed',
  'job.assigned',
  'request.sent',
  'request.completed',
  'approval.requested',
  'approval.answered',
  'timesheet.submitted',
  'timesheet.approved',
  'deadline.due_soon',
  'deadline.missed',
  'proposal.signed',
] as const;

/** The commands a rule may issue. */
export const RULE_COMMANDS = ['notify.requested', 'work.create_from_template'] as const;
export const RULE_RECIPIENTS = ['job_members', 'client_contacts'] as const;
export const PORTAL_RIGHTS = ['sign', 'pay', 'upload', 'approve'] as const;

/** The notices the service picks itself, one per kind of recipient (`AutomationRules.noticeKey`). */
const RULE_NOTICES = ['work.automation', 'work.automation_contact'];

export type RuleCommand = (typeof RULE_COMMANDS)[number];

/** A condition the editor does not show (a rule may hold up to ten); kept as it is on save. */
interface RuleCondition {
  field: string;
  op: string;
  value: unknown;
}

export interface RuleForm {
  name: string;
  event: string;
  /** Days to wait after the event; '' for none. */
  afterDays: string;
  /** One optional "only if <fact> is <value>" condition; both '' for none. */
  conditionField: string;
  conditionValue: string;
  command: RuleCommand;
  /** A notice other than the usual one, set outside this editor; '' lets the service pick by the recipients. */
  eventKey: string;
  recipients: string;
  right: string;
  serviceKey: string;
  period: string;
  /** Repeat every that many days; '' for once. */
  repeatEveryDays: string;
  /** Conditions after the first one, kept unchanged. */
  otherConditions: RuleCondition[];
}

export const EMPTY_RULE: RuleForm = {
  name: '',
  event: 'job.status_changed',
  afterDays: '',
  conditionField: '',
  conditionValue: '',
  command: 'notify.requested',
  eventKey: '',
  recipients: 'job_members',
  right: 'upload',
  serviceKey: '',
  period: '',
  repeatEveryDays: '',
  otherConditions: [],
};

export type RuleProblem =
  'name' | 'afterDays' | 'condition' | 'serviceKey' | 'period' | 'repeat' | null;

const FACT = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;
const SERVICE_KEY = /^[a-z][a-z0-9_-]{0,39}$/;
const PERIOD = /^\d{4}(-(0[1-9]|1[0-2]|Q[1-4]|W[0-5]\d))?$/;

/** A whole number from `min` to `max`, or '' (none). */
function daysOk(text: string, min: number, max: number): boolean {
  if (text.trim() === '') return true;
  if (!/^\d{1,3}$/.test(text.trim())) return false;
  const n = Number(text.trim());
  return n >= min && n <= max;
}

function conditionOk(f: RuleForm): boolean {
  const field = f.conditionField.trim();
  const value = f.conditionValue.trim();
  if (field === '' && value === '') return true;
  return FACT.test(field) && value !== '';
}

function actionProblem(f: RuleForm): RuleProblem {
  if (f.command === 'notify.requested') return null;
  if (!SERVICE_KEY.test(f.serviceKey.trim())) return 'serviceKey';
  return f.period.trim() === '' || PERIOD.test(f.period.trim()) ? null : 'period';
}

/** The first thing wrong with the form, or null when it can be sent. */
export function ruleProblem(f: RuleForm): RuleProblem {
  if (f.name.trim() === '') return 'name';
  if (!daysOk(f.afterDays, 0, 365)) return 'afterDays';
  if (!conditionOk(f)) return 'condition';
  const action = actionProblem(f);
  if (action) return action;
  return daysOk(f.repeatEveryDays, 1, 365) ? null : 'repeat';
}

const numberOr = (text: string): number | null => (text.trim() === '' ? null : Number(text.trim()));

function actionOf(f: RuleForm) {
  if (f.command === 'notify.requested') {
    return {
      command: f.command,
      params: {
        ...(f.eventKey ? { eventKey: f.eventKey } : {}),
        recipients: f.recipients,
        ...(f.recipients === 'client_contacts' ? { right: f.right } : {}),
      },
    };
  }
  return {
    command: f.command,
    params: {
      serviceKey: f.serviceKey.trim(),
      ...(f.period.trim() ? { period: f.period.trim() } : {}),
    },
  };
}

function conditionsOf(f: RuleForm): RuleCondition[] {
  const field = f.conditionField.trim();
  const first = field ? [{ field, op: 'eq', value: f.conditionValue.trim() }] : [];
  return [...first, ...f.otherConditions];
}

/**
 * The rule as `AutomationData`. Fields left empty are sent as null so an edit (a merge patch) clears them; a create
 * leaves them out.
 */
export function ruleBody(f: RuleForm, forEdit = false): Record<string, unknown> {
  const afterDays = numberOr(f.afterDays);
  const repeat = numberOr(f.repeatEveryDays);
  const body: Record<string, unknown> = {
    name: f.name.trim().slice(0, 120),
    trigger: {
      event: f.event,
      ...(afterDays !== null || forEdit ? { afterDays } : {}),
    },
    conditions: conditionsOf(f),
    action: actionOf(f),
  };
  if (repeat !== null || forEdit) body.repeatEveryDays = repeat;
  return body;
}

interface RuleData {
  name?: string;
  trigger?: { event?: string; afterDays?: number | null };
  conditions?: RuleCondition[];
  action?: { command?: string; params?: Record<string, unknown> };
  repeatEveryDays?: number | null;
}

/** A scalar as text ('' for none); a list or object (never in these fields) as JSON. */
function textOf(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/** The form for an existing rule (edit); values the form has no control for are kept as they are. */
export function formOfRule(rule: RecordEnvelope): RuleForm {
  const data = rule.data as RuleData;
  const params = data.action?.params ?? {};
  const [first, ...rest] = data.conditions ?? [];
  const editable = first !== undefined && first.op === 'eq' && typeof first.value !== 'object';
  const command = (RULE_COMMANDS as readonly string[]).includes(data.action?.command ?? '')
    ? (data.action?.command as RuleCommand)
    : EMPTY_RULE.command;
  return {
    ...EMPTY_RULE,
    name: data.name ?? '',
    event: data.trigger?.event ?? EMPTY_RULE.event,
    afterDays: textOf(data.trigger?.afterDays),
    conditionField: editable ? first.field : '',
    conditionValue: editable ? textOf(first.value) : '',
    otherConditions: editable ? rest : (data.conditions ?? []),
    command,
    eventKey: RULE_NOTICES.includes(textOf(params.eventKey)) ? '' : textOf(params.eventKey),
    recipients: textOf(params.recipients) || EMPTY_RULE.recipients,
    right: textOf(params.right) || EMPTY_RULE.right,
    serviceKey: textOf(params.serviceKey),
    period: textOf(params.period),
    repeatEveryDays: textOf(data.repeatEveryDays),
  };
}

/** What a rule row says: its name, the event key and details, the command key and whether it is on. */
export interface RuleRow {
  id: string;
  name: string;
  event: string;
  afterDays: number | null;
  /** The conditions as `field = value` (`in` lists joined by commas, other operators by their sign). */
  conditions: string[];
  command: string;
  repeatEveryDays: number | null;
  on: boolean;
}

const OP_SIGN: Record<string, string> = { eq: '=', ne: '≠', gte: '≥', lte: '≤', in: '∈' };

/** One condition as short text; ids and codes only, as the rule holds them. */
function conditionText(c: RuleCondition): string {
  const value = Array.isArray(c.value) ? c.value.map(textOf).join(', ') : textOf(c.value);
  return `${c.field} ${OP_SIGN[c.op] ?? c.op} ${value}`;
}

export function ruleRow(rule: RecordEnvelope): RuleRow {
  const data = rule.data as RuleData;
  return {
    id: rule.id,
    name: data.name ?? '',
    event: data.trigger?.event ?? '',
    afterDays: data.trigger?.afterDays ?? null,
    conditions: (data.conditions ?? []).map(conditionText),
    command: data.action?.command ?? '',
    repeatEveryDays: data.repeatEveryDays ?? null,
    on: rule.status.key === 'on',
  };
}

/** The server's move that turns the rule off (`pause`) or on (`resume`), when it offers one. */
export function toggleOf(rule: RecordEnvelope): RecordAction | undefined {
  return rule.actions.find(
    (a) => a.kind === 'transition' && (a.key === 'pause' || a.key === 'resume'),
  );
}
