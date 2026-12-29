import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { csvTables } from '../src/i18n/csvTables';
import { firmPortalTables } from '../src/i18n/firmPortalTables';
import { firmTables } from '../src/i18n/firmTables';
import { portalTables } from '../src/i18n/portalTables';
import { posix, reachable, sourceFiles } from './support/importGraph';

// vitest runs from apps/client
const ROOT = process.cwd();
const SRC = resolve(ROOT, 'src');
const FIRM_KEYS = Object.keys(firmTables.bg);

/** Route files outside the firm workspace: what a taxpayer, a portal client or a signed-out visitor can open. */
function otherRoutes(): string[] {
  return sourceFiles(resolve(SRC, 'app')).filter((f) => !posix(SRC, f).startsWith('app/firm/'));
}

/** The [keys] a file names literally. */
function keysIn(file: string, keys: readonly string[]): string[] {
  const code = readFileSync(file, 'utf8');
  return keys.filter((key) => code.includes(`'${key}'`) || code.includes(`"${key}"`));
}

describe('the firm workspace text loads with the firm area (MB07)', () => {
  it('is not in the catalogue until firmCatalog.ts loads, then is there in both languages', async () => {
    vi.resetModules();
    const fresh = await import('../src/i18n/messages');
    const bg = fresh.messages.bg as Record<string, string>;
    const en = fresh.messages.en as Record<string, string>;
    expect(bg['common.continue']).toBe('Продължи');
    expect(FIRM_KEYS.filter((key) => bg[key] !== undefined)).toEqual([]);

    await import('../src/i18n/firmCatalog');
    expect(FIRM_KEYS.filter((key) => bg[key] === undefined)).toEqual([]);
    expect(Object.keys(firmTables.en).filter((key) => en[key] === undefined)).toEqual([]);
    expect(bg['firm.doc.title']).toBe(firmTables.bg['firm.doc.title']);
  });

  it('has no key of the core catalogue (a split must not change any text)', async () => {
    vi.resetModules();
    const fresh = await import('../src/i18n/messages');
    const core = Object.keys(fresh.messages.bg);
    expect(FIRM_KEYS.filter((key) => core.includes(key))).toEqual([]);
  });

  it('is loaded by the firm shell, which every firm route renders in', () => {
    const layout = readFileSync(resolve(SRC, 'app/firm/_layout.tsx'), 'utf8');
    expect(layout).toMatch(/FirmShell/);
    const shell = readFileSync(resolve(SRC, 'features/firm/components/FirmShell.tsx'), 'utf8');
    expect(shell).toMatch(/^import '\.\.\/\.\.\/\.\.\/i18n\/firmCatalog';$/m);
  });

  it('is not used by any module a route outside the firm area imports', () => {
    const outside = reachable(otherRoutes());
    const users = [...outside]
      .filter((file) => !posix(SRC, file).startsWith('i18n/'))
      .flatMap((file) => keysIn(file, FIRM_KEYS).map((key) => `${posix(SRC, file)}: ${key}`));
    expect(users).toEqual([]);
    const files = [...outside].map((f) => posix(SRC, f));
    expect(files).not.toContain('i18n/firmCatalog.ts');
    expect(files).not.toContain('i18n/firmTables.ts');
  });
});

/** The portal's own tables and those it shares with the firm workspace follow the same rules. */
const AREAS = [
  { catalog: 'portalCatalog', tables: portalTables, shells: ['portal'], folders: ['app/portal/'] },
  {
    catalog: 'firmPortalCatalog',
    tables: firmPortalTables,
    shells: ['firm', 'portal'],
    folders: ['app/firm/', 'app/portal/'],
  },
] as const;

const SHELLS = {
  firm: 'features/firm/components/FirmShell.tsx',
  portal: 'features/portal/components/PortalShell.tsx',
} as const;

describe.each(AREAS)('the text of $catalog loads with its area (MB07)', (area) => {
  const keys = Object.keys(area.tables.bg);

  it('is not in the catalogue until it loads, then is there in both languages', async () => {
    vi.resetModules();
    const fresh = await import('../src/i18n/messages');
    const bg = fresh.messages.bg as Record<string, string>;
    const en = fresh.messages.en as Record<string, string>;
    expect(keys.filter((key) => bg[key] !== undefined)).toEqual([]);

    await import(`../src/i18n/${area.catalog}.ts`);
    expect(keys.filter((key) => bg[key] === undefined)).toEqual([]);
    expect(Object.keys(area.tables.en).filter((key) => en[key] === undefined)).toEqual([]);
  });

  it('is loaded by the shell of each of its areas', () => {
    for (const name of area.shells) {
      const layout = readFileSync(resolve(SRC, `app/${name}/_layout.tsx`), 'utf8');
      expect(layout).toMatch(name === 'firm' ? /FirmShell/ : /PortalShell/);
      const shell = readFileSync(resolve(SRC, SHELLS[name]), 'utf8');
      expect(shell).toContain(`import '../../../i18n/${area.catalog}';`);
    }
  });

  it('is not used by any module a route outside its areas imports', () => {
    const routes = sourceFiles(resolve(SRC, 'app')).filter(
      (f) => !area.folders.some((folder) => posix(SRC, f).startsWith(folder)),
    );
    const users = [...reachable(routes)]
      .filter((file) => !posix(SRC, file).startsWith('i18n/'))
      .flatMap((file) => keysIn(file, keys).map((key) => `${posix(SRC, file)}: ${key}`));
    expect(users).toEqual([]);
  });
});

describe('the text about CSV files loads with the screens that read them (MB07)', () => {
  it('is not in the catalogue until a module that shows it loads', async () => {
    vi.resetModules();
    const fresh = await import('../src/i18n/messages');
    const bg = fresh.messages.bg as Record<string, string>;
    const keys = Object.keys(csvTables.bg);
    expect(keys.filter((key) => bg[key] !== undefined)).toEqual([]);

    await import('../src/i18n/csvIssues');
    expect(keys.filter((key) => bg[key] === undefined)).toEqual([]);
  });

  it('is not named by any module of the start page or of a route without a CSV file', () => {
    const routes = sourceFiles(resolve(SRC, 'app')).filter(
      (f) => !/^app\/(documents|firm)\//.test(posix(SRC, f)),
    );
    const users = [...reachable(routes)]
      .filter((file) => !posix(SRC, file).startsWith('i18n/'))
      .flatMap((file) =>
        keysIn(file, Object.keys(csvTables.bg)).map((key) => `${posix(SRC, file)}: ${key}`),
      );
    expect(users).toEqual([]);
  });
});
