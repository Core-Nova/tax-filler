/**
 * The text of the phone number, text-message, e-mail and notification settings and of the unsubscribe page, by
 * language: the tables settingsCatalog.ts adds to `messages` when a screen that shows them loads (MB07). Data only;
 * messages.ts reads its type.
 */
import { emailUnsubscribeMessages } from './emailUnsubscribeMessages';
import { notificationMessages } from './notificationMessages';
import { phoneMessages } from './phoneMessages';

export const settingsTables = {
  bg: {
    ...notificationMessages.bg,
    ...phoneMessages.bg,
    ...emailUnsubscribeMessages.bg,
  },
  en: {
    ...notificationMessages.en,
    ...phoneMessages.en,
    ...emailUnsubscribeMessages.en,
  },
} as const;

export type SettingsTables = typeof settingsTables;
