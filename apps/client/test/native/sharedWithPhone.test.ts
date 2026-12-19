import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHARED_WITH_PHONE } from './sharedWithPhone';

describe('the list of web tests that also run on the phone', () => {
  it('names files that exist, once each, in order', () => {
    expect(SHARED_WITH_PHONE.filter((file) => !existsSync(file))).toEqual([]);
    expect(new Set(SHARED_WITH_PHONE).size).toBe(SHARED_WITH_PHONE.length);
    expect([...SHARED_WITH_PHONE].sort()).toEqual([...SHARED_WITH_PHONE]);
  });

  it('lists only tests of the web project, not the native adapter tests', () => {
    expect(SHARED_WITH_PHONE.filter((file) => file.startsWith('test/native/'))).toEqual([]);
  });
});
