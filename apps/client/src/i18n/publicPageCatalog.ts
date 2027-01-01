/**
 * Adds the text of a firm's public page, its sign-up and its join (publicPageTables.ts) to `messages` (MB07). The
 * screens of features/publicPage import this one, so the text is there before they render; test/firmCatalog.test.ts
 * checks that every route which shows a key loads it and that the start page does not.
 */
import { publicPageTables } from './publicPageTables';
import { registerMessages } from './messages';

registerMessages(publicPageTables);
