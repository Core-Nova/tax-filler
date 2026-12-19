import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { firmTables } from '../src/i18n/firmTables';
import { posix, reachable, sourceFiles } from './support/importGraph';

// vitest runs from apps/client
const ROOT = process.cwd();
const SRC = resolve(ROOT, 'src');
const FIRM_KEYS = Object.keys(firmTables.bg);

/** Route files outside the firm workspace: what a taxpayer, a portal client or a signed-out visitor can open. */
function otherRoutes(): string[] {
  return sourceFiles(resolve(SRC, 'app')).filter((f) => !posix(SRC, f).startsWith('app/firm/'));
}

/** The firm-only keys a file names literally. */
function firmKeysIn(file: string): string[] {
  const code = readFileSync(file, 'utf8');
  return FIRM_KEYS.filter((key) => code.includes(`'${key}'`) || code.includes(`"${key}"`));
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
      .flatMap((file) => firmKeysIn(file).map((key) => `${posix(SRC, file)}: ${key}`));
    expect(users).toEqual([]);
    const files = [...outside].map((f) => posix(SRC, f));
    expect(files).not.toContain('i18n/firmCatalog.ts');
    expect(files).not.toContain('i18n/firmTables.ts');
  });
});
