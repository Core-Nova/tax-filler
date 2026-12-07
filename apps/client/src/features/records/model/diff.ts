import type { FieldSpec, Patch } from './types';

const isEmpty = (v: unknown) => v === undefined || v === null || v === '';

function same(a: unknown, b: unknown): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Keys whose value differs between the two objects (an empty string equals no value). */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((key) => !same(before[key], after[key]));
}

/** RFC 7396 merge patch of only the changed fields; a cleared field is `null`. */
export function mergePatch(before: Record<string, unknown>, after: Record<string, unknown>): Patch {
  const patch: Patch = {};
  for (const key of diff(before, after)) patch[key] = isEmpty(after[key]) ? null : after[key];
  return patch;
}

const DECIMAL = /^-?\d+(\.\d+)?$/;

/** Text the person types while editing: money keeps only the amount text, everything else is a string. */
export type Draft = Record<string, string>;

/** Starting point of an edit: the current values as text. */
export function toDraft(data: Record<string, unknown>, fields: FieldSpec[]): Draft {
  const draft: Draft = {};
  for (const spec of fields) {
    const v = data[spec.key];
    if (v === undefined || v === null) draft[spec.key] = '';
    else if (spec.kind === 'money')
      draft[spec.key] = String((v as { amount?: string }).amount ?? '');
    else draft[spec.key] = String(v);
  }
  return draft;
}

/** Keys whose typed text is not a valid number or amount. */
export function invalidKeys(draft: Draft, fields: FieldSpec[]): string[] {
  return fields
    .filter((s) => (s.kind === 'money' || s.kind === 'number') && draft[s.key] !== '')
    .filter((s) => !DECIMAL.test(draft[s.key] ?? ''))
    .map((s) => s.key);
}

function typed(text: string, spec: FieldSpec, before: unknown): unknown {
  if (text === '') return null;
  if (spec.kind === 'money') {
    const currency = (before as { currency?: string } | null | undefined)?.currency;
    return { amount: text, currency: currency ?? 'EUR' };
  }
  if (spec.kind === 'number' && typeof before === 'number') return Number(text);
  return text;
}

/** The record data as it would be after the edit: untouched keys stay, edited ones take the typed value. */
export function fromDraft(
  before: Record<string, unknown>,
  draft: Draft,
  fields: FieldSpec[],
): Record<string, unknown> {
  const after = { ...before };
  for (const spec of fields) {
    if (spec.readOnly) continue;
    const text = draft[spec.key] ?? '';
    after[spec.key] = same(typed(text, spec, before[spec.key]), before[spec.key])
      ? before[spec.key]
      : typed(text, spec, before[spec.key]);
  }
  return after;
}
