import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Expo Router refuses to load when a route file `x.tsx` and a folder `x/` with `index.tsx` both exist (two routes for one
 * address). firm/billing.tsx next to firm/billing/index.tsx broke the whole web app once.
 */
const APP = join(__dirname, '..', 'src', 'app');

/** Every `x.tsx` that has a sibling folder `x/` holding `index.tsx`, as paths below app/. */
export function routeConflicts(dir: string, base = ''): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
  const out: string[] = [];
  for (const e of entries.filter((x) => x.isDirectory())) {
    const sub = readdirSync(join(dir, e.name));
    if (files.has(`${e.name}.tsx`) && sub.includes('index.tsx')) out.push(`${base}${e.name}`);
    out.push(...routeConflicts(join(dir, e.name), `${base}${e.name}/`));
  }
  return out;
}

describe('route files', () => {
  it('has no x.tsx next to a folder x/ with index.tsx', () => {
    expect(routeConflicts(APP)).toEqual([]);
  });
});
