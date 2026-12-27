import { isZero, parseAmount } from '../../accounting/model/amounts';
import { parseDay } from '../../accounting/model/days';

/** How a field is typed and read. `signed` is an amount that may be below zero. */
type FieldKind = 'amount' | 'signed' | 'percent' | 'whole' | 'day' | 'text' | 'code' | 'flag';

export interface FieldSpec {
  name: string;
  kind: FieldKind;
  required?: boolean;
  /** What an empty field is sent as; null when left out. */
  empty?: string | number | boolean;
  /** There is a sentence under the field (`firm.corp.hint.<part>.<name>`). */
  hint?: boolean;
  /** Fields that mean nothing after this one changed. */
  clears?: readonly string[];
  /** Set by the screen, not typed by the person. */
  hidden?: boolean;
}

/** One group of fields of a form: a single set, or a list of sets the person adds to. */
export interface FormPart {
  key: string;
  many: boolean;
  /** Asked for even when nothing is typed; otherwise an untouched single set is left out. */
  must?: boolean;
  fields: readonly FieldSpec[];
}

/** Fields as typed. */
export type Draft = Record<string, string>;
/** The drafts of a form by part; a part that is no list has exactly one. */
export type Drafts = Record<string, Draft[]>;
/** What the drafts say, by part, in the shape the API takes. */
export type Values = Record<string, Record<string, unknown>[]>;

type Problem = 'required' | 'amount' | 'percent' | 'whole' | 'day';
export interface DraftProblem {
  part: string;
  row: number;
  field: string;
  problem: Problem;
}

const typedOf = (spec: FieldSpec, value: unknown, lang: 'bg' | 'en'): string => {
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')
    return '';
  const text = String(value);
  switch (spec.kind) {
    case 'amount':
    case 'signed':
      if (!spec.required && isZero(text)) return '';
      return lang === 'bg' ? text.replace('.', ',') : text;
    case 'percent':
      return lang === 'bg' ? text.replace('.', ',') : text;
    case 'day':
      return `${text.slice(8, 10)}.${text.slice(5, 7)}.${text.slice(0, 4)}`;
    default:
      return text;
  }
};

/** Stored values as a person edits them: the decimal sign and the day of the language, no zeros in optional fields. */
export const draftOf = (
  fields: readonly FieldSpec[],
  value: Readonly<object> | null,
  lang: 'bg' | 'en',
): Draft =>
  Object.fromEntries(
    fields.map((spec) => [
      spec.name,
      typedOf(spec, (value as Record<string, unknown> | null)?.[spec.name], lang),
    ]),
  );

const PERCENT = /^(100([.]0{1,4})?|\d{1,2}([.]\d{1,4})?)$/;

/** The value of one typed field, or what is wrong with it. */
function readField(spec: FieldSpec, typed: string): { value: unknown } | { problem: Problem } {
  const text = typed.trim();
  if (text === '') {
    return spec.required ? { problem: 'required' } : { value: spec.empty ?? null };
  }
  switch (spec.kind) {
    case 'amount':
    case 'signed': {
      const amount = parseAmount(text);
      const wrong = amount === null || (spec.kind === 'amount' && amount.startsWith('-'));
      return wrong ? { problem: 'amount' } : { value: amount };
    }
    case 'percent': {
      const percent = text.replace(',', '.');
      return PERCENT.test(percent) ? { value: percent } : { problem: 'percent' };
    }
    case 'whole':
      return /^\d{1,7}$/.test(text) ? { value: Number(text) } : { problem: 'whole' };
    case 'day': {
      const day = parseDay(text);
      return day ? { value: day } : { problem: 'day' };
    }
    case 'flag':
      return { value: text === 'true' };
    default:
      return { value: text };
  }
}

/** One set of fields, or the first field of it that is wrong. */
function readRow(
  part: FormPart,
  draft: Draft,
  row: number,
): { value: Record<string, unknown> } | { wrong: DraftProblem } {
  const value: Record<string, unknown> = {};
  for (const spec of part.fields) {
    const read = readField(spec, draft[spec.name] ?? '');
    if ('problem' in read) {
      return { wrong: { part: part.key, row, field: spec.name, problem: read.problem } };
    }
    value[spec.name] = read.value;
  }
  return { value };
}

/** Reads every field of a form; the first one that is wrong stops it, so the person is taken to one place. */
export function readDrafts(
  parts: readonly FormPart[],
  drafts: Drafts,
): { values: Values } | { wrong: DraftProblem } {
  const values: Values = {};
  for (const part of parts) {
    // a set nobody touched is left out as a whole, so its required fields do not ask for anything
    const asked = (drafts[part.key] ?? []).filter(
      (draft) => part.many || part.must === true || !isBlank(part, draft),
    );
    const rows = asked.map((draft, row) => readRow(part, draft, row));
    const wrong = rows.find((read) => 'wrong' in read);
    if (wrong) return wrong;
    values[part.key] = rows.flatMap((read) => ('value' in read ? [read.value] : []));
  }
  return { values };
}

/** Whether nothing is typed in a set of fields. */
export const isBlank = (part: FormPart, draft: Draft): boolean =>
  part.fields.every((spec) => (draft[spec.name] ?? '').trim() === '');

/** A draft after one field was typed or chosen. */
export const typedInto = (draft: Draft, spec: FieldSpec, value: string): Draft => ({
  ...draft,
  ...Object.fromEntries((spec.clears ?? []).map((name) => [name, ''])),
  [spec.name]: value,
});

export const emptyDraft = (part: FormPart, given: Draft = {}): Draft => ({
  ...Object.fromEntries(part.fields.map((spec) => [spec.name, ''])),
  ...given,
});
