import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

/** The firm's public page as the BFF answers it (AF56, `FirmPublicPage`); `version` 0 while nothing is set. */
export type PublicPage = Schemas['FirmPublicPage'];
export type PublicPageUpdate = Schemas['FirmPublicPageUpdate'];

/** What the member edits: the page's fields as plain strings and lists. */
export interface PublicPageForm {
  enabled: boolean;
  slug: string;
  introBg: string;
  introEn: string;
  howBg: string;
  howEn: string;
  serviceIds: string[];
  leadOwnerId: string;
  notifyMemberIds: string[];
  poaWithProposal: boolean;
}

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

export function formOf(page: PublicPage): PublicPageForm {
  return {
    enabled: page.enabled,
    slug: page.slug ?? '',
    introBg: page.intro.bg ?? '',
    introEn: page.intro.en ?? '',
    howBg: page.howItWorks.bg ?? '',
    howEn: page.howItWorks.en ?? '',
    serviceIds: page.serviceIds,
    leadOwnerId: page.leadOwnerId ?? '',
    notifyMemberIds: page.notifyMemberIds,
    poaWithProposal: page.poaWithProposal,
  };
}

const texts = (bg: string, en: string) => ({ bg: bg.trim(), en: en.trim() });

/** The whole page to send (a PUT replaces it). */
export function updateOf(form: PublicPageForm): PublicPageUpdate {
  return {
    enabled: form.enabled,
    slug: form.slug.trim() === '' ? null : form.slug.trim(),
    intro: texts(form.introBg, form.introEn),
    howItWorks: texts(form.howBg, form.howEn),
    serviceIds: form.serviceIds,
    leadOwnerId: form.leadOwnerId === '' ? null : form.leadOwnerId,
    notifyMemberIds: form.notifyMemberIds,
    poaWithProposal: form.poaWithProposal,
  };
}

/** The problem found before sending: an open page needs a well-formed address. */
export function localProblem(form: PublicPageForm): 'slug_required' | 'slug_invalid' | null {
  if (form.slug.trim() === '') return form.enabled ? 'slug_required' : null;
  return SLUG_PATTERN.test(form.slug.trim()) ? null : 'slug_invalid';
}

const KNOWN = new Set([
  'record_changed',
  'slug_taken',
  'validation_failed',
  'service_not_live',
  'precondition_required',
]);

/** The copy key suffix of a refused save; an unknown code reads as `generic`. */
export function problemKey(code: string): string {
  return KNOWN.has(code) ? code : 'generic';
}

export const toggled = (list: readonly string[], value: string): string[] =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
