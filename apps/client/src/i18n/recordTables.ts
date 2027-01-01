/**
 * The text of a record's panel (features/records: fields, moves, history, locks, conflicts), by language: the table
 * recordCatalog.ts adds to `messages` when a module that shows it loads (MB07). Data only; messages.ts reads its type.
 */
import { recordMessages } from './recordMessages';

export const recordTables = {
  bg: { ...recordMessages.bg },
  en: { ...recordMessages.en },
} as const;

export type RecordTables = typeof recordTables;
