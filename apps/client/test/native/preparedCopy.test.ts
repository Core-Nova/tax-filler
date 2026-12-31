import { describe, expect, it } from 'vitest';
import { downloadPreparedCopy } from '../../src/features/caseDeletion/api/preparedCopy';

describe('the prepared copy on a phone (V49)', () => {
  it('has no download: the screen says to use the web app', () => {
    expect(downloadPreparedCopy).toBeNull();
  });
});
