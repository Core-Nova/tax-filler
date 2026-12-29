/**
 * Adds the portal's own text (portalTables.ts) to `messages` (MB07). The portal shell imports it, so the text is there
 * before a portal screen renders; test/firmCatalog.test.ts checks that no other screen uses these keys.
 */
import { portalTables } from './portalTables';
import { registerMessages } from './messages';

registerMessages(portalTables);
