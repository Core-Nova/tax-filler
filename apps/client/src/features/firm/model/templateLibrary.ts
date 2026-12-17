import type {
  FirmTemplate,
  FirmTemplateContent,
  FirmTemplateInput,
  FirmTemplateItem,
} from '@taxfiller/api-types';

/** The kinds of firm template (AF38), in the order the screen lists them. */
export const TEMPLATE_KINDS = ['task_list', 'checklist', 'request_list', 'message'] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

export function isTemplateKind(value: string): value is TemplateKind {
  return (TEMPLATE_KINDS as readonly string[]).includes(value);
}

/** The editor's state: texts as typed (numbers as text), one line per item. */
export interface TemplateForm {
  kind: TemplateKind;
  name: string;
  subject: string;
  body: string;
  title: string;
  dueInDays: string;
  items: ItemForm[];
}

export interface ItemForm {
  text: string;
  dueInDays: string;
  urgent: boolean;
}

export const emptyItem = (): ItemForm => ({ text: '', dueInDays: '', urgent: false });

export function emptyForm(kind: TemplateKind): TemplateForm {
  return {
    kind,
    name: '',
    subject: '',
    body: '',
    title: '',
    dueInDays: '',
    items: kind === 'message' ? [] : [emptyItem()],
  };
}

export function formOf(template: Pick<FirmTemplate, 'kind' | 'name' | 'content'>): TemplateForm {
  const kind = isTemplateKind(template.kind) ? template.kind : 'checklist';
  const c = template.content;
  return {
    kind,
    name: template.name,
    subject: c.subject ?? '',
    body: c.body ?? '',
    title: c.title ?? '',
    dueInDays: c.dueInDays === undefined ? '' : String(c.dueInDays),
    items: (c.items ?? []).map((item) => ({
      text: item.text ?? '',
      dueInDays: item.dueInDays === undefined ? '' : String(item.dueInDays),
      urgent: item.priority === 'urgent',
    })),
  };
}

const whole = (value: string): number | undefined => {
  const n = Number(value.trim());
  return value.trim() !== '' && Number.isInteger(n) && Math.abs(n) <= 365 ? n : undefined;
};

/** The content to send: what the kind uses and nothing else; empty list lines are dropped. */
export function contentOf(form: TemplateForm): FirmTemplateContent {
  if (form.kind === 'message') return { subject: form.subject, body: form.body };
  const items: FirmTemplateItem[] = form.items
    .filter((item) => item.text.trim() !== '')
    .map((item) => {
      if (form.kind !== 'task_list') return { text: item.text };
      const due = whole(item.dueInDays);
      return {
        text: item.text,
        ...(due === undefined ? {} : { dueInDays: due }),
        ...(item.urgent ? { priority: 'urgent' as const } : {}),
      };
    });
  if (form.kind !== 'request_list') return { items };
  const due = whole(form.dueInDays);
  return {
    items,
    ...(form.title.trim() ? { title: form.title } : {}),
    ...(due === undefined ? {} : { dueInDays: due }),
  };
}

export const inputOf = (form: TemplateForm): FirmTemplateInput => ({
  kind: form.kind,
  name: form.name.trim(),
  content: contentOf(form),
});

export type FormProblem = 'name' | 'subject' | 'body' | 'items' | 'due';

/** What is missing before a save is worth sending; the service still checks the fields. */
export function formProblem(form: TemplateForm): FormProblem | null {
  if (form.name.trim() === '') return 'name';
  if (form.kind === 'message') {
    if (form.subject.trim() === '') return 'subject';
    return form.body.trim() === '' ? 'body' : null;
  }
  if (form.items.every((item) => item.text.trim() === '')) return 'items';
  const dues = [form.dueInDays, ...form.items.map((item) => item.dueInDays)];
  return dues.some((due) => due.trim() !== '' && whole(due) === undefined) ? 'due' : null;
}

/** `{key}` placeholder for a field of the picker. */
export const placeholder = (key: string) => `{${key}}`;

/** The text with the field put at the end (the picker adds to the field that has the cursor's turn). */
export function withField(text: string, key: string): string {
  const gap = text === '' || /\s$/.test(text) ? '' : ' ';
  return `${text}${gap}${placeholder(key)}`;
}

const TOKEN = /\{([a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)?)\}/g;

/** The fields a text names, once each, in order. */
export function fieldsIn(text: string): string[] {
  return [...new Set([...text.matchAll(TOKEN)].map((m) => m[1] ?? ''))];
}

/** The fields of the whole form that are not in the allowed list (what a save would refuse). */
export function unknownFields(form: TemplateForm, allowed: readonly string[]): string[] {
  const texts = [form.subject, form.body, form.title, ...form.items.map((item) => item.text)];
  return [...new Set(texts.flatMap(fieldsIn))].filter((key) => !allowed.includes(key));
}

/** The names the member's own context can fill: the client's name comes from the job's record, the sender from `me`. */
export function contextOf(values: {
  clientName?: string | undefined;
  entityName?: string | undefined;
  firmName?: string | undefined;
  senderName?: string | undefined;
}): Record<string, string> {
  const context: Record<string, string> = {};
  if (values.clientName) context['client.name'] = values.clientName;
  if (values.entityName) context['entity.name'] = values.entityName;
  if (values.firmName) context['firm.name'] = values.firmName;
  if (values.senderName) context['sender.name'] = values.senderName;
  return context;
}

/** What using a template on a job makes, for the line under the button (a code, the screen has the text). */
export function appliedKey(kind: string): string {
  return `firm.tplib.applied.${kind}`;
}

const KNOWN_ERRORS = [
  'duplicate',
  'validation_failed',
  'record_changed',
  'archived',
  'record_locked',
];

/** The text key of a refusal's code; a code without text reads as the generic one. */
export function errorKeyOf(code: string): string {
  return `firm.tplib.error.${KNOWN_ERRORS.includes(code) ? code : 'generic'}`;
}
