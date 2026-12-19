// The list of known firm-hop findings (hopBaseline.json) stays honest: every entry has a reason, names a test file that
// exists, and is written in the form the observer produces. That an entry still applies is checked by the observer in
// the test file it names (hops.ts, `afterAll`); that no new finding appears is checked after every test that imports the
// firm harness.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadBaseline } from './hops.js';

const entries = loadBaseline();

describe('hopBaseline.json', () => {
  it('has a reason of real length and an existing test file for every entry', () => {
    for (const entry of entries) {
      expect(entry.reason.length, entry.key).toBeGreaterThan(40);
      const found = ['../../', '../', '../integration/'].some((dir) =>
        existsSync(new URL(`${dir}${entry.test}`, import.meta.url)),
      );
      expect(found, `${entry.test} exists`).toBe(true);
    }
  });

  it("lists an entry once and in the observer's form", () => {
    const keys = entries.map((e) => `${e.test} ${e.key}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const entry of entries) {
      expect(entry.key, entry.test).toMatch(
        /^(request|answer) [a-z-]+\.yaml (GET|POST|PUT|PATCH|DELETE) \//,
      );
    }
  });
});
