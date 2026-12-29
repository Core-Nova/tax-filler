/**
 * The text about CSV files, by language (the broker's trades card and what is wrong in a refused file): the tables
 * csvCatalog.ts adds to `messages` when a screen that reads such a file loads (MB07). Data only; messages.ts reads its
 * type.
 */
import { brokerCsvMessages } from './brokerCsvMessages';
import { csvIssueMessages } from './csvIssueMessages';

export const csvTables = {
  bg: {
    ...brokerCsvMessages.bg,
    ...csvIssueMessages.bg,
  },
  en: {
    ...brokerCsvMessages.en,
    ...csvIssueMessages.en,
  },
} as const;

export type CsvTables = typeof csvTables;
