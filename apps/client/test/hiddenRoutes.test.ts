import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hiddenTabOptions } from '../src/features/firm/components/hiddenTab';

/**
 * expo-router 58 treats a tab declared with `href: null` as hidden and, when such a route is focused (direct address,
 * reload, link from the More screen), replaces it with the first tab. Every screen of a tab layout must therefore be
 * declared without `href: null`; this walks the route files so a new screen is covered.
 */
const APP = join(__dirname, '..', 'src', 'app');
const SHELLS = [
  { dir: 'firm', shell: 'features/firm/components/FirmShell.tsx' },
  { dir: 'portal', shell: 'features/portal/components/PortalShell.tsx' },
];

/** Folders whose dynamic route is declared with its full name in the layout. */
const NESTED: Record<string, string> = {
  record: 'record/[type]/[id]',
  billing: 'billing/[tab]',
  settings: 'settings/[tab]',
};

const routeNames = (dir: string): string[] =>
  readdirSync(join(APP, dir))
    .filter((f) => !f.startsWith('_'))
    .map((f) => (statSync(join(APP, dir, f)).isDirectory() ? f : f.replace(/\.tsx$/, '')));

describe.each(SHELLS)('$dir shell', ({ dir, shell }) => {
  const source = readFileSync(join(__dirname, '..', 'src', shell), 'utf8');

  it('declares no tab with href: null or hidden', () => {
    expect(source).not.toMatch(/href:\s*null/);
    expect(source).not.toMatch(/hidden:\s*true/);
  });

  it.each(routeNames(dir))('declares the route %s in the layout', (name) => {
    const nested = NESTED[name] ?? name;
    expect(source).toMatch(new RegExp(`['"]${nested.replace(/[[\]]/g, '\\$&')}['"]`));
  });
});

describe('hiddenTabOptions', () => {
  it('keeps the route out of the bar without marking it hidden', () => {
    const options = hiddenTabOptions('Title') as Record<string, unknown>;
    expect(options.href).toBeUndefined();
    expect(options.hidden).toBeUndefined();
    expect(options.tabBarButton).toBeTypeOf('function');
    expect((options.tabBarButton as () => unknown)()).toBeNull();
  });
});
