import type { RecordEnvelope, SaftReadiness, SaftReadinessRequest } from '@taxfiller/api-types';

/** The size classes of the Accounting Act (art. 19) the SAF-T roll-out table is keyed on. */
export const SIZE_CLASSES = ['micro', 'small', 'medium', 'large'] as const;
export type SizeClass = (typeof SIZE_CLASSES)[number];

/** The currencies the roll-out table's thresholds may be in; the service refuses a mismatch (422). */
export const SAFT_CURRENCIES = ['BGN', 'EUR'] as const;

/** What the member types for the check; the service decides the rest and stores nothing. */
export interface SaftForm {
  sizeClass: SizeClass | '';
  /** `''` means not known: the service then names the fact it is missing. */
  vat: 'yes' | 'no' | '';
  netSalesRevenue: string;
  taxesAndContributions: string;
  currency: string;
}

export const EMPTY_SAFT_FORM: SaftForm = {
  sizeClass: '',
  vat: '',
  netSalesRevenue: '',
  taxesAndContributions: '',
  currency: 'BGN',
};

/** AF41: the size class practice-service holds for an entity and the balance-sheet date it was determined for. */
export interface StoredSizeClass {
  sizeClass: SizeClass;
  asOf: string;
}

const isSizeClass = (value: unknown): value is SizeClass =>
  typeof value === 'string' && (SIZE_CLASSES as readonly string[]).includes(value);

/**
 * The stored size class of the chosen entity, or of the only entity when none is chosen; `undefined` when there is
 * none (or no date with it, which the service never stores).
 */
export function storedSizeClass(
  entities: RecordEnvelope[],
  entityId: string | undefined,
): StoredSizeClass | undefined {
  const only = entities.length === 1 ? entities[0] : undefined;
  const entity = entityId ? entities.find((e) => e.id === entityId) : only;
  const data = entity?.data ?? {};
  const asOf = data['sizeClassAsOf'];
  if (!isSizeClass(data['sizeClass']) || typeof asOf !== 'string') return undefined;
  return { sizeClass: data['sizeClass'], asOf };
}

/** The form to start from: the stored class prefilled (the member may still change it), else empty. */
export function saftFormFor(stored: StoredSizeClass | undefined): SaftForm {
  return stored ? { ...EMPTY_SAFT_FORM, sizeClass: stored.sizeClass } : EMPTY_SAFT_FORM;
}

/** A typed amount as the contract's decimal string (a comma is read as the point); `undefined` when it is no amount. */
export function amountOf(text: string): string | undefined {
  const value = text.trim().replace(',', '.');
  return /^\d{1,15}(\.\d{1,2})?$/.test(value) ? value : undefined;
}

/** The message key of what is wrong with the form, or null. An empty amount is allowed (not known). */
export function saftProblem(form: SaftForm): string | null {
  if (form.sizeClass === '') return 'firm.bridge.saft.sizeMissing';
  for (const text of [form.netSalesRevenue, form.taxesAndContributions]) {
    if (text.trim() !== '' && amountOf(text) === undefined) return 'firm.bridge.saft.amountInvalid';
  }
  return null;
}

/** The request body; the currency is sent only with an amount, the entity only when the client file is on one. */
export function saftBody(
  clientId: string,
  entityId: string | undefined,
  form: SaftForm,
): SaftReadinessRequest {
  const revenue = amountOf(form.netSalesRevenue);
  const taxes = amountOf(form.taxesAndContributions);
  return {
    clientId,
    ...(entityId ? { entityId } : {}),
    sizeClass: form.sizeClass as SizeClass,
    ...(form.vat === '' ? {} : { vatRegistered: form.vat === 'yes' }),
    ...(revenue ? { netSalesRevenue: revenue } : {}),
    ...(taxes ? { taxesAndContributions: taxes } : {}),
    ...(revenue || taxes ? { currency: form.currency } : {}),
  };
}

/** The wording of a phase or a source's statement in the person's language (English when that is missing). */
export function byLanguage(text: Record<string, string> | undefined, lang: 'bg' | 'en'): string {
  return text?.[lang] ?? text?.en ?? '';
}

/** True when any date the answer rests on is not confirmed by two sources (the caveat then has to be shown). */
export function needsVerify(result: SaftReadiness): boolean {
  return (
    result.verify === true ||
    result.phase?.verify === true ||
    result.couldBe?.verify === true ||
    (result.candidates?.length ?? 0) > 0
  );
}

/** A message key for a refused call: the check's own problem codes, else the generic ones. */
export function bridgeNotice(problem: { status: number; code?: string }): {
  key: string;
  reload: boolean;
} {
  if (problem.status === 404) return { key: 'firm.bridge.off', reload: false };
  if (problem.code === 'currency_mismatch')
    return { key: 'firm.bridge.saft.currency', reload: false };
  if (problem.code === 'saft_table_missing')
    return { key: 'firm.bridge.saft.noTable', reload: false };
  if (problem.code === 'index_too_large')
    return { key: 'firm.bridge.indexTooLarge', reload: false };
  if (problem.status === 403) return { key: 'firm.guard.forbidden', reload: false };
  if (problem.status === 400 || problem.status === 422)
    return { key: 'firm.eng.invalid', reload: false };
  return { key: 'firm.guard.failed', reload: false };
}
