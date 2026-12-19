import type { components } from '@taxfiller/api-types';
import type { MessageKey } from '../../../i18n/messages';

/** The shapes of `/api/v1/help/*` and `/api/v1/support/*` (contracts/openapi/bff.yaml, OP08). */
export type HelpArticleSummary = components['schemas']['HelpArticleSummary'];
export type HelpArticle = components['schemas']['HelpArticle'];
export type SupportRequest = components['schemas']['SupportRequest'];
export type SupportCategory = components['schemas']['SupportCategory'];
export type SupportStatus = components['schemas']['SupportStatus'];
export type NewSupportRequest = components['schemas']['NewSupportRequest'];
export type HelpLanguage = HelpArticle['language'];

/** The subjects a person picks from, in the order shown. */
export const SUPPORT_CATEGORIES: readonly SupportCategory[] = [
  'account',
  'documents',
  'filing',
  'payments',
  'other',
];

export const MAX_MESSAGE = 4000;

export const categoryKey = (category: SupportCategory): MessageKey => `help.category.${category}`;

export const statusKey = (status: SupportStatus): MessageKey => `help.status.${status}`;

/** Plain text to paragraphs: a blank line starts a new one. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/** The request to send, or the message key of what is missing. */
export function toRequest(
  category: SupportCategory | undefined,
  message: string,
): { ok: true; value: NewSupportRequest } | { ok: false; error: MessageKey } {
  if (!category) return { ok: false, error: 'help.support.chooseCategory' };
  const text = message.trim();
  if (!text) return { ok: false, error: 'help.support.messageRequired' };
  if (text.length > MAX_MESSAGE) return { ok: false, error: 'help.support.messageTooLong' };
  return { ok: true, value: { category, message: text } };
}
