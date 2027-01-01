/**
 * The text of client approval by link, by language: the table approvalLinkCatalog.ts adds to `messages` when a screen
 * that shows it loads (MB07). Data only; messages.ts reads its type.
 */
import { approvalLinkMessages } from './approvalLinkMessages';

export const approvalLinkTables = {
  bg: { ...approvalLinkMessages.bg },
  en: { ...approvalLinkMessages.en },
} as const;

export type ApprovalLinkTables = typeof approvalLinkTables;
