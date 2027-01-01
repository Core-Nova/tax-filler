/**
 * Adds the text of client approval by link (approvalLinkTables.ts) to `messages` (MB07). The client's page and the
 * accountant's panel import this one, so the text is there before they render; test/firmCatalog.test.ts checks that
 * every route which shows a key loads it and that the start page does not.
 */
import { approvalLinkTables } from './approvalLinkTables';
import { registerMessages } from './messages';

registerMessages(approvalLinkTables);
