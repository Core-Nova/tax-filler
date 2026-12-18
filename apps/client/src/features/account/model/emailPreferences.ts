import type { AccountEmailPreferences } from '@taxfiller/api-types';
import type { MessageKey } from '../../../i18n/messages';

export type EmailCategory = AccountEmailPreferences['categories'][number];

/** The text of a category; a category this app does not know yet is shown by its code, never hidden. */
const NAMES: Record<string, { name: MessageKey; hint: MessageKey }> = {
  security: { name: 'emailPrefs.security', hint: 'emailPrefs.security.hint' },
  transactional: { name: 'emailPrefs.transactional', hint: 'emailPrefs.transactional.hint' },
  reminders: { name: 'emailPrefs.reminders', hint: 'emailPrefs.reminders.hint' },
  digest: { name: 'emailPrefs.digest', hint: 'emailPrefs.digest.hint' },
};

export function categoryText(category: string): { name: MessageKey; hint: MessageKey } | undefined {
  return NAMES[category];
}

/** Optional categories first (the ones the person can change), then the fixed ones. */
export function orderCategories(categories: EmailCategory[]): EmailCategory[] {
  return [...categories].sort((a, b) => Number(b.optional) - Number(a.optional));
}
