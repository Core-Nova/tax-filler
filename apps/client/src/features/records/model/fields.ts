import type { Language } from '../../../i18n/messages';
import type { FieldSpec } from './types';

export interface FieldRow {
  key: string;
  label: string;
  kind: FieldSpec['kind'];
  text: string;
  empty: boolean;
}

const CURRENCY = { BGN: 'лв', EUR: '€' } as const;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Money is shown as the amount string it arrived as plus the currency; never parsed to a float. */
export function moneyText(value: unknown): string {
  if (!isObject(value) || typeof value.amount !== 'string') return '';
  const currency = String(value.currency ?? '');
  const sign = CURRENCY[currency as keyof typeof CURRENCY] ?? currency;
  return `${value.amount} ${sign}`.trim();
}

function dateText(value: string, lang: Language): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(date);
}

function textOf(value: unknown, spec: FieldSpec, lang: Language): string {
  if (value === undefined || value === null || value === '') return '';
  if (spec.kind === 'money') return moneyText(value);
  if (spec.kind === 'date') return dateText(String(value), lang);
  if (spec.kind === 'enum') {
    const option = spec.options?.find((o) => o.value === value);
    return option ? option.label[lang] : String(value);
  }
  return String(value);
}

/** The rows the panel shows: one per described field, in the order of `fields`. */
export function fieldRows(
  data: Record<string, unknown>,
  fields: FieldSpec[],
  lang: Language = 'bg',
): FieldRow[] {
  return fields.map((spec) => {
    const text = textOf(data[spec.key], spec, lang);
    return { key: spec.key, label: spec.label[lang], kind: spec.kind, text, empty: text === '' };
  });
}
