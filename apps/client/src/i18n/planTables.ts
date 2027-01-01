/**
 * The text of the paid plans (features/plans: the offer, the order, the contract and its end), by language: the table
 * planCatalog.ts adds to `messages` when a screen that shows it loads (MB07). Data only; messages.ts reads its type.
 */
import { planMessages } from './planMessages';

export const planTables = {
  bg: { ...planMessages.bg },
  en: { ...planMessages.en },
} as const;

export type PlanTables = typeof planTables;
