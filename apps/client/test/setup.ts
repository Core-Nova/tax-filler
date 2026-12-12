import { configure } from '@testing-library/react';

/**
 * A failed read is retried with a random back-off before the screen shows its error, so on a busy machine the error can
 * take longer than the library's one second. Waiting longer costs nothing when the element appears at once.
 */
configure({ asyncUtilTimeout: 8_000 });
