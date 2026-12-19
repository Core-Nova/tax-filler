/**
 * Text used only by the firm workspace, kept out of the catalogue every visitor downloads (MB07). Importing this module
 * adds the firm tables (firmTables.ts) to `messages`: the firm shell imports it, so on the web the text arrives in the
 * firm area's own chunk and is there before a firm screen renders. A key of these tables must not be used outside the
 * firm area; test/firmCatalog.test.ts checks that.
 */
import { firmTables } from './firmTables';
import { registerMessages } from './messages';

registerMessages(firmTables);
