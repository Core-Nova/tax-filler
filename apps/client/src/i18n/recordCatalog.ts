/**
 * Adds the text of a record's panel (recordTables.ts) to `messages` (MB07). The modules of features/records that show
 * it import this one, so the text is there before they render; test/firmCatalog.test.ts checks that every route which
 * shows a key loads it and that the start page does not.
 */
import { recordTables } from './recordTables';
import { registerMessages } from './messages';

registerMessages(recordTables);
