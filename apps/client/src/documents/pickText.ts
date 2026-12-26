/**
 * Copying values out of the recognised text of a page or photo (K27): which input a tapped value goes to, and how it is
 * written there. The person decides what a value means; the server checks it again when it is saved.
 */
import type { DocumentText, FoundValue } from '@taxfiller/api-types';
import { initialInputs, isChoice } from './logic';
import type { ProposalField } from './types';

/** What was tapped: a value the scan recognised, or a whole line of text. */
export type Picked = Pick<FoundValue, 'kind' | 'value'>;

export const TEXT_LINE = 'text';

const MONEY_TYPES = ['money', 'amount', 'currency'];

/** The field types a value may go to by itself, without the person choosing the input first. */
function fitsType(kind: string, fieldType: string): boolean {
  if (kind === 'amount') return MONEY_TYPES.includes(fieldType);
  if (kind === TEXT_LINE) return fieldType === 'text';
  if (kind === 'egn' && fieldType === 'personal_id') return true;
  return fieldType === kind;
}

function typeOf(field: Pick<ProposalField, 'type'>): string {
  return (field.type ?? 'text').toLowerCase();
}

/** Can a tapped value be written in this input at all? A date never goes into an amount. */
function accepts(kind: string, field: ProposalField): boolean {
  const type = typeOf(field);
  if (type === 'checkbox' || isChoice(field)) return false;
  return kind === TEXT_LINE || type === 'text' || fitsType(kind, type);
}

/** The input the person was last in when the value can go there, else the first empty input made for it. */
export function targetFor(
  picked: Picked,
  fields: readonly ProposalField[],
  inputs: Readonly<Record<string, string>>,
  focused: string | undefined,
): ProposalField | undefined {
  const chosen = fields.find((f) => f.key === focused);
  if (chosen && accepts(picked.kind, chosen)) return chosen;
  return fields.find(
    (f) => !isChoice(f) && fitsType(picked.kind, typeOf(f)) && (inputs[f.key] ?? '').trim() === '',
  );
}

/** The value as the person would write it in that input ("1234.56" becomes "1234,56" in Bulgarian). */
export function writtenValue(picked: Picked, field: ProposalField, lang: 'bg' | 'en'): string {
  // a text input keeps a line as it was read; every other type is written like a stored value
  if (picked.kind === TEXT_LINE) return picked.value;
  const written = initialInputs([{ ...field, value: picked.value, confidence: 1 }], lang);
  return written[field.key] ?? picked.value;
}

/** Repeated values are offered once (a total is often printed twice under the same words). */
export function distinctFound(text: DocumentText): FoundValue[] {
  const seen = new Set<string>();
  return text.found.filter((f) => {
    const key = `${f.kind}|${f.value}|${f.label}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
