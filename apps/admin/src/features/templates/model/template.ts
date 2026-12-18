import type { components } from '@taxfiller/api-types';

import { ApiError } from '../../../api/http';

/** The shapes of `GET /api/admin/templates*` (contracts/openapi/bff.yaml, X18). */
export type EmailTemplate = components['schemas']['AdminTemplate'];
export type TemplatePreview = components['schemas']['AdminTemplatePreview'];
export type TemplateParam = components['schemas']['AdminTemplateParam'];
export type Locale = EmailTemplate['locales'][number];

const CATEGORY_LABELS: Record<EmailTemplate['category'], string> = {
  security: 'Security (always sent)',
  transactional: 'Transactional (always sent)',
  reminders: 'Reminders (can be unsubscribed)',
  digest: 'Digest (can be unsubscribed)',
};

export function categoryLabel(category: EmailTemplate['category']): string {
  return CATEGORY_LABELS[category];
}

export const LOCALE_LABELS: Record<Locale, string> = { bg: 'Bulgarian', en: 'English' };

const PROBLEMS: Record<string, string> = {
  staff_role_required: 'Only the ADMIN role may use the email templates.',
  second_factor_required: 'Sign in again with a second factor to use the email templates.',
  not_found:
    'Email templates are not switched on in this environment (flag admin.email_templates).',
  template_not_found: 'That template does not exist.',
  locale_not_found: 'That language does not exist.',
  no_verified_address: 'Your account has no verified email address to send the test to.',
  address_unavailable: 'Your address could not be looked up just now. Try again in a moment.',
  rate_limited: 'Five test mails an hour is the limit. Try again later.',
  send_failed: 'The mail provider did not accept the test mail.',
  upstream_unavailable: 'The notification service is not reachable.',
};

export function templateProblemText(error: unknown): string {
  if (error instanceof ApiError) {
    return PROBLEMS[error.code] ?? `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}
