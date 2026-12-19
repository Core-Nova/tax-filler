import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STORAGE_INVENTORY } from '../src/features/cookieConsent/model/storageInventory';
import { messages } from '../src/i18n/messages';
import { sourceFiles } from './support/importGraph';

/**
 * Keeps the cookie settings ("What we keep in your browser") true: what the web app writes into the browser must be
 * exactly the entries of STORAGE_INVENTORY, which is also what the settings panel lists.
 */
const SRC = join(__dirname, '..', 'src');

/** Cookies the app does not write itself: they come with a Set-Cookie of the BFF or the identity pages. Read from the
 * cookie registry of the cookie notice (docs/legal/cookies.yaml) when the repository has it. */
const REGISTRY = join(__dirname, '..', '..', '..', 'docs', 'legal', 'cookies.yaml');

const withoutComments = (code: string): string =>
  code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');

const files = sourceFiles(SRC).map((path) => ({
  path,
  code: withoutComments(readFileSync(path, 'utf8')),
}));

/** Constant `NAME = 'literal'` anywhere in the source. */
function constantValue(name: string): string | undefined {
  const pattern = new RegExp(`\\b${name}\\s*(?::\\s*string\\s*)?=\\s*'([^']+)'`);
  for (const file of files) {
    const hit = pattern.exec(file.code);
    if (hit) return hit[1];
  }
  return undefined;
}

/** Files that touch a browser storage API, and which API. */
function filesUsing(api: RegExp): string[] {
  return files.filter((f) => api.test(f.code)).map((f) => f.path);
}

/** Keys passed to `.get/.set/.remove(KEY` in [file]. */
function keysUsedIn(code: string): string[] {
  const values = [...code.matchAll(/\.(?:set|get|remove)\(\s*([A-Z][A-Z0-9_]+)\b/g)].map((hit) =>
    constantValue(hit[1]!),
  );
  return values.filter((value): value is string => value !== undefined);
}

/** The feature (or theme) folder a file belongs to: the adapter and the code that names its key sit together. */
const familyOf = (path: string): string => path.replace(/[\\/](api|hooks|model)[\\/][^\\/]+$/, '');

/** Keys written through the files that use localStorage, and their siblings in the same folder. */
function writtenLocalKeys(): string[] {
  const roots = files.filter((f) => /\blocalStorage\b/.test(f.code)).map((f) => familyOf(f.path));
  const family = files.filter((f) => roots.some((root) => familyOf(f.path).startsWith(root)));
  return [...new Set(family.flatMap((f) => keysUsedIn(f.code)))].sort();
}

const inventoryNames = (setBy: 'client' | 'server', kind: 'local' | 'cookie'): string[] =>
  STORAGE_INVENTORY.filter((e) => e.setBy === setBy && e.kind === kind)
    .flatMap((e) => e.names)
    .sort();

describe('browser storage inventory', () => {
  it('lists exactly the localStorage keys the web app writes', () => {
    expect(writtenLocalKeys()).toEqual(inventoryNames('client', 'local'));
  });

  it('finds the three known writers (the scan itself works)', () => {
    expect(writtenLocalKeys()).toEqual(['tf.portal.entity', 'tf.theme.mode', 'tf_cookie_consent']);
  });

  it('has no other browser storage: no sessionStorage, IndexedDB, Cache Storage or document.cookie writes', () => {
    // A new use needs a new `kind` in the inventory, a row in the settings and a change to this test.
    expect(filesUsing(/\bsessionStorage\b/)).toEqual([]);
    expect(filesUsing(/\bindexedDB\b/)).toEqual([]);
    expect(filesUsing(/\bcaches\.(open|match)\b/)).toEqual([]);
    expect(filesUsing(/\bdocument\.cookie\b/)).toEqual([]);
    expect(filesUsing(/serviceWorker\.register/)).toEqual([]);
  });

  it('has no entry that the app does not own: client-written entries are all localStorage', () => {
    expect(inventoryNames('client', 'cookie')).toEqual([]);
  });

  // Exceptions: these cookie names are set by the server, not by the app, so the scan cannot find them. They are
  // checked against the cookie registry of the notice instead. The admin panel cookies are not part of this app.
  it('lists server-set cookies only when the cookie registry knows them', () => {
    if (!existsSync(REGISTRY)) return;
    const registry = readFileSync(REGISTRY, 'utf8');
    for (const name of inventoryNames('server', 'cookie')) {
      expect(registry, name).toContain(`'${name}'`);
    }
  });

  it('has bg and en text for every entry and no duplicate names', () => {
    const all = STORAGE_INVENTORY.flatMap((e) => e.names);
    expect(new Set(all).size).toBe(all.length);
    for (const lang of ['bg', 'en'] as const) {
      const texts = messages[lang] as Record<string, string>;
      for (const e of STORAGE_INVENTORY) {
        for (const part of ['purpose', 'lifetime']) {
          expect(texts[`cookies.storage.${e.id}.${part}`], `${lang} ${e.id} ${part}`).toBeTruthy();
        }
      }
    }
  });
});
