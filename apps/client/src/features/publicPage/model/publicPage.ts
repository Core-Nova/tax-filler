import type { components } from '@taxfiller/api-types';
import { currencyLabel, formatDecimal } from '../../../interview/logic';
import { signUpProblem } from '../../auth';

type Schemas = components['schemas'];

/** A firm's open public page (`PublicFirmPage` of bff.yaml): texts, services with the catalogue fee, sign-up state. */
export type PublicFirmPage = Schemas['PublicFirmPage'];
export type PublicFirmService = Schemas['PublicFirmService'];

/** The flag that shows the page, its sign-up and join (AF56). */
export const PUBLIC_PAGE_FLAG = 'portal.public_page';

/** Where the firm's page and its two forms live. */
export const pagePath = (slug: string) => `/firms/${slug}`;
export const signUpPath = (slug: string) => `/firms/${slug}/sign-up`;
export const joinPath = (slug: string) => `/firms/${slug}/join`;

/** A firm id (uuid); one that is not is a missing page without a call. */
export const isFirmId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** The address rule of bff.yaml; a slug that is not one is a missing page without a call. */
export const isSlug = (slug: string) => /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/.test(slug);

/** The firm's text in the language, else the other one; empty when it wrote none. */
export function pageText(texts: Readonly<Record<string, string>>, lang: 'bg' | 'en'): string {
  const other = lang === 'bg' ? 'en' : 'bg';
  return (texts[lang] ?? '').trim() || (texts[other] ?? '').trim();
}

/** The catalogue fee as text ("120,00 EUR"), or undefined when the service has none. Decimal strings stay strings. */
export function feeText(service: PublicFirmService, lang: 'bg' | 'en'): string | undefined {
  const fee = service.feeFrom;
  if (!fee) return undefined;
  return `${formatDecimal(fee.amount, lang)} ${currencyLabel(fee.currency)}`;
}

/** The fee line: with VAT included, or saying that the firm is not VAT registered (V47). */
export const feeKey = (service: PublicFirmService) =>
  service.vatRate === null ? 'pub.fee.noVat' : 'pub.fee.withVat';

/** The privacy link, only when it is an https address. */
export const privacyLink = (page: PublicFirmPage) =>
  page.privacyUrl?.startsWith('https://') ? page.privacyUrl : undefined;

/** The text key of how often a service repeats; none for a single piece of work. */
export function recurrenceKey(service: PublicFirmService): string | undefined {
  const r = service.recurrence;
  return r && r !== 'none' ? `pub.recurrence.${r}` : undefined;
}

/** What she typed in the sign-up form. */
export interface SignUpForm {
  name: string;
  email: string;
  password: string;
  terms: boolean;
  privacy: boolean;
  news: boolean;
}

export const EMPTY_FORM: SignUpForm = {
  name: '',
  email: '',
  password: '',
  terms: false,
  privacy: false,
  news: false,
};

/** The part of the form a message belongs to. */
export type FormField = 'name' | 'email' | 'password' | 'terms' | 'privacy';

/** The first thing to correct before the form goes to the BFF, with the `pub.error.*` or `error.*` key of its text. */
export function formProblem(form: SignUpForm): { field: FormField; key: string } | undefined {
  if (form.name.trim() === '') return { field: 'name', key: 'pub.error.name_required' };
  const base = signUpProblem(form.email, form.password, true);
  if (base && base.field !== 'form') return { field: base.field, key: `error.${base.code}` };
  if (!form.terms) return { field: 'terms', key: 'pub.error.terms_required' };
  if (!form.privacy) return { field: 'privacy', key: 'pub.error.privacy_required' };
  return undefined;
}

/** Seconds from a 429 to whole minutes, at least one. */
export const waitMinutes = (retryAfterMs: number | undefined) =>
  Math.max(1, Math.ceil((retryAfterMs ?? 60_000) / 60_000));
