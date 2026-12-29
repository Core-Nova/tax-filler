/**
 * The text only the portal (routes under /portal) shows, by language: the tables portalCatalog.ts adds to `messages`
 * when the portal loads (MB07). Data only; messages.ts reads its type.
 */
import { portalReturnSummaryMessages } from './portalReturnSummaryMessages';
import { portalJourneyMessages } from './portalJourneyMessages';
import { portalReturnDocsMessages } from './portalReturnDocsMessages';
import { portalNoticesMessages } from './portalNoticesMessages';

export const portalTables = {
  bg: {
    ...portalReturnSummaryMessages.bg,
    ...portalJourneyMessages.bg,
    ...portalReturnDocsMessages.bg,
    ...portalNoticesMessages.bg,
  },
  en: {
    ...portalReturnSummaryMessages.en,
    ...portalJourneyMessages.en,
    ...portalReturnDocsMessages.en,
    ...portalNoticesMessages.en,
  },
} as const;

export type PortalTables = typeof portalTables;
