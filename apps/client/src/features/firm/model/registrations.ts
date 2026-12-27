import type {
  RecordAction,
  RecordEnvelope,
  RegistrationData,
  RegistrationTerm,
  RegistrationType,
} from '@taxfiller/api-types';
import type { FieldSpec } from '../../records';
import { validDay } from './reports';

export type RegistrationDocument = NonNullable<RegistrationData['documents']>[number];
export type Channel = NonNullable<RegistrationData['channel']>;

export const CHANNELS: readonly Channel[] = ['electronic', 'paper'];

export const STATUSES = [
  'preparing',
  'waiting_client',
  'signed',
  'filed',
  'instructions',
  'entered',
  'refused',
  'withdrawn',
] as const;

/** Before the application is with the authority: the term after the event still runs. */
const BEFORE_FILING = new Set(['preparing', 'waiting_client', 'signed']);

export const registrationOf = (record: RecordEnvelope): Partial<RegistrationData> => record.data;

/** Whether the person may change its fields now: the service offers `edit` and nothing locks the record. */
export const mayEdit = (record: RecordEnvelope): boolean =>
  record.lock === null && record.actions.some((a) => a.kind === 'edit');

/** One input of a move: a day (empty means today where it is optional) or a text. */
export interface MoveInput {
  name: string;
  kind: 'day' | 'text';
  required: boolean;
  /** The day may be still to come (the officer's date). */
  future?: boolean;
}

const day = (name: string): MoveInput => ({ name, kind: 'day', required: false });
const note = (name: string): MoveInput => ({ name, kind: 'text', required: false });

const INPUTS: Record<string, MoveInput> = {
  signedOn: day('signedOn'),
  incomingNumber: { name: 'incomingNumber', kind: 'text', required: true },
  filedOn: day('filedOn'),
  instructionsDue: { name: 'instructionsDue', kind: 'day', required: true, future: true },
  enteredOn: day('enteredOn'),
  entryNumber: note('entryNumber'),
  refusedOn: day('refusedOn'),
  comment: note('comment'),
};

/** The moves the registration card runs itself, so the record panel does not list them a second time. */
export const REGISTRATION_MOVES = [
  'ask-client',
  'back',
  'sign',
  'file',
  'instruct',
  'answer',
  'enter',
  'refuse',
  'withdraw',
  'prepare-again',
];

const ORDER = [
  'sign',
  'file',
  'enter',
  'answer',
  'ask-client',
  'instruct',
  'prepare-again',
  'back',
  'refuse',
  'withdraw',
];

/** The place of a move among the buttons; one this client does not know comes last. */
function rank(key: string): number {
  const at = ORDER.indexOf(key);
  return at >= 0 ? at : ORDER.length;
}

/** The moves the server allows now, the usual next step first and the withdrawal last. */
export function movesOf(record: RecordEnvelope): RecordAction[] {
  return record.actions
    .filter((a) => a.kind === 'transition')
    .sort((a, b) => rank(a.key) - rank(b.key));
}

/** What a move asks for; a name this client does not know is asked as a text that may stay empty. */
export const inputsOf = (action: RecordAction): MoveInput[] =>
  (action.input ?? []).map((name) => INPUTS[name] ?? note(name));

/** The first input that does not fit, with what is wrong; the service checks the same. */
export function moveProblem(
  inputs: MoveInput[],
  values: Record<string, string>,
  today: string,
): { name: string; code: 'required' | 'day' | 'future' } | null {
  for (const input of inputs) {
    const value = (values[input.name] ?? '').trim();
    if (value === '' && input.required) return { name: input.name, code: 'required' };
    if (value === '' || input.kind === 'text') continue;
    if (!validDay(value)) return { name: input.name, code: 'day' };
    if (!input.future && value > today) return { name: input.name, code: 'future' };
  }
  return null;
}

/** The inputs a person filled in; the empty ones are left to the service (today). */
export function moveValues(values: Record<string, string>): Record<string, string> {
  const filled = Object.entries(values)
    .map(([name, value]) => [name, value.trim()] as const)
    .filter(([, value]) => value !== '');
  return Object.fromEntries(filled);
}

/** The term after the event as a copy key with its number; null when no law sets one. */
export function termLine(
  term: RegistrationTerm | undefined,
): { key: string; values: Record<string, string> } | null {
  if (term?.days !== undefined) {
    return { key: 'firm.regs.term.days', values: { count: String(term.days) } };
  }
  if (term?.months !== undefined) {
    return { key: 'firm.regs.term.months', values: { count: String(term.months) } };
  }
  return null;
}

/** The documents with one marked as received today, or as not received again. */
export function toggledDocument(
  documents: RegistrationDocument[],
  index: number,
  today: string,
): RegistrationDocument[] {
  return documents.map((document, i) => {
    if (i !== index) return document;
    const { receivedOn, ...rest } = document;
    return receivedOn ? rest : { ...rest, receivedOn: today };
  });
}

/** How many of the documents that are always needed came in. */
export function documentCount(documents: RegistrationDocument[]): { got: number; all: number } {
  const needed = documents.filter((d) => !d.optional);
  return { got: needed.filter((d) => d.receivedOn).length, all: needed.length };
}

export interface FollowUpRow {
  key: string;
  name: RegistrationType['name'];
  term: RegistrationTerm | undefined;
  jobId: string | null;
}

/** The work after the entry, each with its job when there is one. */
export function followUpRows(record: RecordEnvelope, type: RegistrationType): FollowUpRow[] {
  const made = registrationOf(record).followUps ?? [];
  return type.followUps.map((f) => ({
    key: f.key,
    name: f.name,
    term: f.term,
    jobId: made.find((m) => m.key === f.key)?.jobId ?? null,
  }));
}

/** Which date a status waits for: the officer's, the expected answer or the end of the term. */
function waitsFor(status: string): 'instructionsDue' | 'expectedOn' | 'due' | null {
  if (status === 'instructions') return 'instructionsDue';
  if (status === 'filed') return 'expectedOn';
  return BEFORE_FILING.has(status) ? 'due' : null;
}

/** The day that matters now as a copy key with its date, and whether it has passed; null when there is none. */
export function nextDate(
  record: RecordEnvelope,
  today: string,
): { key: string; date: string; late: boolean } | null {
  const field = waitsFor(record.status.key);
  const date = field ? registrationOf(record)[field] : undefined;
  return field && date ? { key: `firm.regs.${field}`, date, late: date < today } : null;
}

export interface RegistrationForm {
  kind: string;
  clientId: string;
  entityId: string;
  eventDate: string;
  channel: Channel;
  note: string;
}

/** The first field a new registration still needs; a company being founded has no entity yet. */
export function formProblem(
  form: RegistrationForm,
  type: RegistrationType | undefined,
): 'kind' | 'client' | 'entity' | 'eventDate' | null {
  if (!type) return 'kind';
  if (!form.clientId) return 'client';
  if (!type.newEntity && !form.entityId) return 'entity';
  return validDay(form.eventDate) ? null : 'eventDate';
}

/** The body of a new registration; title, documents, term and fee come from its kind in the service. */
export function registrationBody(form: RegistrationForm): Record<string, unknown> {
  return {
    kind: form.kind,
    clientId: form.clientId,
    channel: form.channel,
    ...(form.entityId ? { entityId: form.entityId } : {}),
    ...(form.eventDate ? { eventDate: form.eventDate } : {}),
    ...(form.note.trim() ? { note: form.note.trim() } : {}),
  };
}

const OWN_PARTS = new Set(['documents', 'followUps']);

/** The fields of the record panel: what may be edited, and of the rest only what is known already. */
export function panelFields(record: RecordEnvelope, fields: FieldSpec[]): FieldSpec[] {
  return fields.filter(
    (f) => !OWN_PARTS.has(f.key) && (!f.readOnly || record.data[f.key] !== undefined),
  );
}
