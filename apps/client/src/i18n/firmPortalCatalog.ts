/**
 * Adds the text the firm workspace and the portal share (firmPortalTables.ts) to `messages` (MB07). Both shells import
 * it; test/firmCatalog.test.ts checks that no other screen uses these keys.
 */
import { firmPortalTables } from './firmPortalTables';
import { registerMessages } from './messages';

registerMessages(firmPortalTables);
