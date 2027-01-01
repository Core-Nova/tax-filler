/**
 * Adds the text of the phone and notification settings (settingsTables.ts) to `messages` (MB07). The screens that show
 * it import this one (account, phone, notification settings, the unsubscribe link), so the text is there before they
 * render; test/firmCatalog.test.ts checks that every route which shows a key loads it and that the start page does not.
 */
import { settingsTables } from './settingsTables';
import { registerMessages } from './messages';

registerMessages(settingsTables);
