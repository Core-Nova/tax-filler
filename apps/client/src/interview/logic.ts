/** Pure interview logic: no React, no I/O, so it is fully unit-tested. */
import { allowedKinds, checkIdentifier } from './identifiers';
import type { AnswerValue, LocalText, Option, Question, Step } from './types';

export const SUPPORTED_SCHEMA_VERSION = 1;

export type RendererKind =
  'single' | 'multi' | 'money' | 'number' | 'percent' | 'date' | 'country' | 'identifier' | 'text';

const RENDERERS: Record<string, RendererKind> = {
  SINGLE: 'single',
  MULTI: 'multi',
  MONEY: 'money',
  NUMBER: 'number',
  PERCENT: 'percent',
  DATE: 'date',
  COUNTRY: 'country',
  IDENTIFIER: 'identifier',
  TEXT: 'text',
};

/** Which component kind renders a type. Unknown types are shown as text (contract rule 2). */
export function rendererFor(type: string): RendererKind {
  return Object.prototype.hasOwnProperty.call(RENDERERS, type) ? RENDERERS[type]! : 'text';
}

/**
 * The value the rule packs give the "Not sure" option of a question (yes / no / not sure). The
 * contract has no flag for it yet, so this one agreed value marks it; it is shown apart from the
 * other answers, as a quieter choice, and sent like any other option.
 */
export const UNSURE_VALUE = 'unsure';

/**
 * The options in the order they are shown and numbered: the question's own order, except that a
 * "Not sure" option goes last. Number keys 1 to 9 follow this order.
 */
export function orderedOptions(question: Pick<Question, 'options'>): Option[] {
  const all = question.options ?? [];
  return [
    ...all.filter((o) => o.value !== UNSURE_VALUE),
    ...all.filter((o) => o.value === UNSURE_VALUE),
  ];
}

/** The key Back goes to, or undefined when there is nowhere to go (the server decides). */
export function backTarget(step: Pick<Step, 'previous'>): string | undefined {
  return typeof step.previous === 'string' && step.previous !== '' ? step.previous : undefined;
}

export type Converted = { ok: AnswerValue } | { error: string };

export interface DateParts {
  day: string;
  month: string;
  year: string;
}

/** Raw input: a string for most types, day/month/year for DATE, an array for MULTI. */
export type RawInput = string | string[] | DateParts;

const DEFAULT_MAX_LENGTH = 500;

/**
 * Strips spaces (including no-break and thin spaces) and turns the decimal mark into a dot.
 * When both a comma and a dot are present, the one written last is the decimal mark and the
 * other one groups thousands ("12,345.50" and "12.345,50" both mean 12345.50).
 */
function normaliseDecimal(raw: string): { text: string } | { error: string } {
  let text = raw.replace(new RegExp('[\\s\\u00a0\\u202f]', 'g'), '');
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    text = lastComma > lastDot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  } else {
    text = text.replace(',', '.');
  }
  if (text === '') return { error: 'required' };
  if (!/^-?\d+(\.\d*)?$/.test(text)) return { error: 'not_a_number' };
  return { text };
}

function checkBounds(n: number, q: Question): string | null {
  if (q.min !== undefined && n < q.min) return 'too_small';
  if (q.max !== undefined && n > q.max) return 'too_large';
  return null;
}

function money(raw: string, q: Question): Converted {
  const norm = normaliseDecimal(raw);
  if ('error' in norm) return norm;
  const negative = norm.text.startsWith('-');
  const [intRaw, fracRaw = ''] = norm.text.replace('-', '').split('.');
  if (fracRaw.length > 2) return { error: 'too_many_decimals' };
  const intPart = (intRaw as string).replace(/^0+(?=\d)/, '');
  const value = `${intPart}.${fracRaw.padEnd(2, '0')}`;
  const n = Number(value) * (negative ? -1 : 1);
  const bound = checkBounds(n, q);
  if (bound) return { error: bound };
  const isZero = Number(value) === 0;
  return { ok: `${negative && !isZero ? '-' : ''}${value}` };
}

function wholeNumber(raw: string, q: Question): Converted {
  const norm = normaliseDecimal(raw);
  if ('error' in norm) return norm;
  if (!/^-?\d+$/.test(norm.text)) return { error: 'not_a_whole_number' };
  const n = Number.parseInt(norm.text, 10);
  const bound = checkBounds(n, q);
  if (bound) return { error: bound };
  return { ok: n };
}

function percent(raw: string, q: Question): Converted {
  const norm = normaliseDecimal(raw.replace('%', ''));
  if ('error' in norm) return norm;
  const negative = norm.text.startsWith('-');
  const [intRaw, fracRaw = ''] = norm.text.replace('-', '').split('.');
  const intPart = (intRaw as string).replace(/^0+(?=\d)/, '');
  const frac = fracRaw.replace(/0+$/, '');
  const text = `${negative ? '-' : ''}${intPart}${frac ? `.${frac}` : ''}`;
  const bound = checkBounds(Number(text), q);
  if (bound) return { error: bound };
  // an integer when whole, a decimal string otherwise
  return { ok: frac ? text : Number.parseInt(text, 10) };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function date(raw: DateParts): Converted {
  const d = raw.day.trim();
  const m = raw.month.trim();
  const y = raw.year.trim();
  if (d === '' && m === '' && y === '') return { error: 'required' };
  if (!/^\d{1,2}$/.test(d) || !/^\d{1,2}$/.test(m) || !/^\d{4}$/.test(y)) {
    return { error: 'not_a_date' };
  }
  const day = Number(d);
  const month = Number(m);
  const year = Number(y);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return { error: 'not_a_date' };
  }
  return { ok: `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
}

function text(raw: string, q: Question): Converted {
  const value = raw.trim();
  if (value === '') return { error: 'required' };
  if (value.length > (q.maxLength ?? DEFAULT_MAX_LENGTH)) return { error: 'too_long' };
  return { ok: value };
}

function country(raw: string): Converted {
  const value = raw.trim().toUpperCase();
  if (value === '') return { error: 'required' };
  if (!/^[A-Z]{2}$/.test(value)) return { error: 'not_a_country' };
  return { ok: value };
}

function identifier(raw: string, q: Question): Converted {
  return checkIdentifier(raw, allowedKinds(q.kinds));
}

/** The value to send for the user's input, or the error code to show. */
export function toAnswerValue(question: Question, raw: RawInput): Converted {
  const kind = rendererFor(question.type);
  if (kind === 'single') {
    return typeof raw === 'string' && raw !== '' ? { ok: raw } : { error: 'required' };
  }
  if (kind === 'multi') {
    return Array.isArray(raw) && raw.length > 0 ? { ok: raw } : { error: 'required' };
  }
  if (kind === 'date') {
    return typeof raw === 'object' && !Array.isArray(raw) ? date(raw) : { error: 'not_a_date' };
  }
  if (typeof raw !== 'string') return { error: 'not_text' };
  switch (kind) {
    case 'money':
      return money(raw, question);
    case 'number':
      return wholeNumber(raw, question);
    case 'percent':
      return percent(raw, question);
    case 'country':
      return country(raw);
    case 'identifier':
      return identifier(raw, question);
    default:
      return text(raw, question);
  }
}

/**
 * Writes a plain decimal string in the user's format: thousands grouped with a normal space
 * (bg) or a comma (en), decimal mark a comma (bg) or a dot (en). Decimals are kept as stored.
 */
export function formatDecimal(text: string, lang: 'bg' | 'en'): string {
  const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(text.trim());
  if (!m) return text;
  const [, sign, intPart, frac] = m;
  const grouped = intPart!.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'bg' ? ' ' : ',');
  const decimalMark = lang === 'bg' ? ',' : '.';
  return `${sign}${grouped}${frac === undefined ? '' : `${decimalMark}${frac}`}`;
}

/** Initial input when the user revisits a question that already has a stored answer. */
export function fromStoredValue(
  question: Question,
  value: AnswerValue | null | undefined,
  lang: 'bg' | 'en',
): RawInput {
  const kind = rendererFor(question.type);
  if (kind === 'multi') {
    if (Array.isArray(value)) return value.map(String);
    // a single option stored while the question was single choice (F1 before pack 2026.0.10) shows as picked
    return typeof value === 'string' && value !== '' ? [value] : [];
  }
  if (kind === 'date') {
    const m = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
    return m ? { day: m[3]!, month: m[2]!, year: m[1]! } : { day: '', month: '', year: '' };
  }
  if (value === null || value === undefined || Array.isArray(value)) return '';
  if (kind === 'money' || kind === 'percent') return formatDecimal(String(value), lang);
  return String(value);
}

/** Adds or removes `value`; an exclusive option clears the rest, and picking another clears it. */
export function toggleMulti(question: Question, current: string[], value: string): string[] {
  if (current.includes(value)) return current.filter((v) => v !== value);
  const exclusive = new Set(
    (question.options ?? []).filter((o) => o.exclusive).map((o) => o.value),
  );
  if (exclusive.has(value)) return [value];
  return [...current.filter((v) => !exclusive.has(v)), value];
}

export function isSupportedSchema(step: Pick<Step, 'schemaVersion'>): boolean {
  return step.schemaVersion <= SUPPORTED_SCHEMA_VERSION;
}

/**
 * A server text (contract `LocalText`, CY19: language tag to text, in the rule pack's languages) in the app's
 * language: that language, else English, else the first language the text has (a pack of another country may have
 * neither of the app's two).
 */
export function localText(text: LocalText | null | undefined, lang: 'bg' | 'en'): string {
  if (!text) return '';
  return text[lang] || text.en || Object.values(text).find((value) => value) || '';
}

/** Percentage of questions answered, 0 to 100. */
export function progressPercent(progress: { answered: number; total: number }): number {
  if (progress.total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((progress.answered / progress.total) * 100)));
}

/** Currency label shown next to an amount: "€" for EUR, "лв" for BGN, else the ISO code. */
export function currencyLabel(currency: string): string {
  if (currency === 'EUR') return '€';
  if (currency === 'BGN') return 'лв';
  return currency;
}

/** True when nothing has been entered yet (an empty field, no option picked, no date part). */
export function isEmptyInput(raw: RawInput): boolean {
  if (typeof raw === 'string') return raw.trim() === '';
  if (Array.isArray(raw)) return raw.length === 0;
  return raw.day.trim() === '' && raw.month.trim() === '' && raw.year.trim() === '';
}

/**
 * Whether input is worth sending when a field loses focus: something is entered, and a date has
 * all three parts (a half-typed date is not an error yet, the user is still on the group).
 */
export function isReadyToSave(raw: RawInput): boolean {
  if (isEmptyInput(raw)) return false;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw.day.trim() !== '' && raw.month.trim() !== '' && raw.year.trim() !== '';
  }
  return true;
}

/** A stable text form of raw input, to tell "changed since the last save" from "just focused and left". */
export function serializeInput(raw: RawInput): string {
  return JSON.stringify(typeof raw === 'string' ? raw.trim() : raw);
}
