/**
 * Adds the text about CSV files (csvTables.ts) to `messages` (MB07). The modules that show it import this one
 * (csvIssues.ts, the broker file card), so the text is there before they render.
 */
import { csvTables } from './csvTables';
import { registerMessages } from './messages';

registerMessages(csvTables);
