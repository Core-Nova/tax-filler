import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REFRESH_TOKEN_KEY } from '../src/features/auth/model/tokenSession';

const SRC = join(__dirname, '..', 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

const rel = (f: string) => relative(SRC, f).split(sep).join('/');
/** Code without comments: a comment that says "never AsyncStorage" is not a use. */
const withoutComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const files = sourceFiles(SRC).map((f) => ({
  path: rel(f),
  text: withoutComments(readFileSync(f, 'utf8')),
}));

/** Key names that mean a secret. */
const SECRET_WORD =
  /token|secret|password|passwd|credential|api[-_]?key|private[-_]?key|session[-_]?id|csrf|verifier/i;

/**
 * Files that use the browser's own storage, and why that is allowed: a theme choice is not a secret; the answer drafts are
 * data kept for the offline queue (on the web only) and are encrypted/cleared by their own rules; the web secure storage
 * is the in-memory store that explicitly refuses localStorage.
 */
const BROWSER_STORAGE_ALLOWED = new Set([
  'theme/themePreference.ts',
  'features/questionnaire/api/persistentStore.ts',
  'features/portal/api/entityChoiceStore.ts',
  'features/cookieConsent/api/consentStorage.ts', // the cookie choice itself: not a secret
  'platform/web/secureStorage.ts',
]);

describe('secrets live in the secure store only (MB11)', () => {
  it('AsyncStorage is not used anywhere', () => {
    const offenders = files
      .filter((f) => /async-storage|AsyncStorage/.test(f.text))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('browser storage is used only by the allowed files', () => {
    const users = files
      .filter((f) => /\b(localStorage|sessionStorage)\b/.test(f.text))
      .map((f) => f.path)
      .filter((p) => !BROWSER_STORAGE_ALLOWED.has(p));
    expect(users).toEqual([]);
  });

  it('no allowed file stores a secret under a secret-looking key', () => {
    const offenders = [...BROWSER_STORAGE_ALLOWED]
      .map((p) => files.find((f) => f.path === p))
      .filter((f): f is { path: string; text: string } => Boolean(f))
      .filter((f) => /(setItem|STORAGE_KEY|KEY\s*=)[^\n]*/.test(f.text))
      .filter((f) => {
        const keys = f.text.match(/(?:_KEY|Key)\s*=\s*['"`]([^'"`]+)['"`]/g) ?? [];
        return keys.some((k) => SECRET_WORD.test(k));
      })
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('cookies are never written by the client', () => {
    expect(files.filter((f) => /document\.cookie\s*=/.test(f.text)).map((f) => f.path)).toEqual([]);
  });

  it('every storage key with a secret word is written through the secure storage adapter only', () => {
    // a constant like REFRESH_TOKEN_KEY may only be passed to `storage.*`, `secureStorage.*` or the adapter files themselves
    const secretKeys = files.flatMap((f) =>
      [...f.text.matchAll(/export const (\w+_KEY)\s*=\s*['"`]([^'"`]+)['"`]/g)]
        .filter((m) => SECRET_WORD.test(m[1] ?? '') || SECRET_WORD.test(m[2] ?? ''))
        .map((m) => ({ file: f.path, name: m[1] ?? '' })),
    );
    expect(secretKeys.map((k) => k.name)).toContain('REFRESH_TOKEN_KEY');
    for (const key of secretKeys) {
      const writers = files.filter((f) =>
        new RegExp(String.raw`(\w+)\.setItem\(\s*${key.name}\b`).test(f.text),
      );
      for (const w of writers) {
        const receivers = [
          ...w.text.matchAll(new RegExp(String.raw`(\w+)\.setItem\(\s*${key.name}\b`, 'g')),
        ];
        for (const r of receivers)
          expect(r[1], `${w.path} writes ${key.name}`).toMatch(/^(storage|secureStorage)$/);
      }
    }
  });

  it('the refresh token key is a keystore entry and the access token has none', () => {
    expect(REFRESH_TOKEN_KEY).toContain('refreshToken');
    expect(files.some((f) => /setItem\([^)]*accessToken/.test(f.text))).toBe(false);
  });

  it('the token session only accepts the platform SecureStorage type', () => {
    const session = files.find((f) => f.path === 'features/auth/model/tokenSession.ts')?.text ?? '';
    expect(session).toMatch(/storage: SecureStorage/);
  });
});
