import { configure } from '@testing-library/react';
// Screens of the firm workspace are rendered here without the firm shell, which loads their text in the app (MB07).
// test/firmCatalog.test.ts checks the split itself on fresh modules.
import '../src/i18n/firmCatalog';

/**
 * A failed read is retried with a random back-off before the screen shows its error, so on a busy machine the error can
 * take longer than the library's one second. Waiting longer costs nothing when the element appears at once.
 */
configure({ asyncUtilTimeout: 8_000 });
