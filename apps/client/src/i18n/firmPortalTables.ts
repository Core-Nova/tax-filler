/**
 * The text the firm workspace and the portal share and no other screen shows, by language: the tables
 * firmPortalCatalog.ts adds to `messages` when either area loads (MB07). Data only; messages.ts reads its type.
 */
import { paymentMethodMessages } from './paymentMethodMessages';
import { bookingMessages } from './bookingMessages';
import { portalQuestionnaireMessages } from './portalQuestionnaireMessages';
import { jobRequestMessages } from './jobRequestMessages';
import { feeLetterMessages } from './feeLetterMessages';
import { chatMessages } from './chatMessages';
import { portalMessages } from './portalMessages';

export const firmPortalTables = {
  bg: {
    ...paymentMethodMessages.bg,
    ...bookingMessages.bg,
    ...portalQuestionnaireMessages.bg,
    ...jobRequestMessages.bg,
    ...feeLetterMessages.bg,
    ...chatMessages.bg,
    ...portalMessages.bg,
  },
  en: {
    ...paymentMethodMessages.en,
    ...bookingMessages.en,
    ...portalQuestionnaireMessages.en,
    ...jobRequestMessages.en,
    ...feeLetterMessages.en,
    ...chatMessages.en,
    ...portalMessages.en,
  },
} as const;

export type FirmPortalTables = typeof firmPortalTables;
