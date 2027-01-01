/**
 * The text of a firm's public page, its sign-up and its join, by language: the table publicPageCatalog.ts adds to
 * `messages` when a screen that shows it loads (MB07). Data only; messages.ts reads its type.
 */
import { publicPageMessages } from './publicPageMessages';

export const publicPageTables = {
  bg: { ...publicPageMessages.bg },
  en: { ...publicPageMessages.en },
} as const;

export type PublicPageTables = typeof publicPageTables;
