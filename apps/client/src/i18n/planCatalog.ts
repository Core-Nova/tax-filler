/**
 * Adds the text of the paid plans (planTables.ts) to `messages` (MB07). The modules of features/plans that other code
 * renders and the account screen import this one, so the text is there before they render; test/firmCatalog.test.ts
 * checks that every route which shows a key loads it and that the start page does not.
 */
import { planTables } from './planTables';
import { registerMessages } from './messages';

registerMessages(planTables);
