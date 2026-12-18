import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '../src');

/** T11: the Documents, check-values, sign-up and Home screens read the theme tokens, not literals. */
const ROOTS = [
  'features/documents',
  'features/home',
  'documents',
  'app/documents',
  'app/sign-up.tsx',
  'app/index.tsx',
  'components/ValueRow.tsx',
  'components/DocumentTile.tsx',
];

function files(path: string): string[] {
  const full = join(SRC, path);
  if (!statSync(full).isDirectory()) return [full];
  return readdirSync(full).flatMap((n) => files(join(path, n)));
}

const SOURCES = ROOTS.flatMap(files).filter((f) => /\.tsx?$/.test(f));

describe('T11 token use', () => {
  it('finds the screens', () => {
    expect(SOURCES.length).toBeGreaterThan(15);
  });

  it.each(SOURCES.map((f) => [f.slice(SRC.length + 1), f]))(
    '%s has no literal style values',
    (_n, f) => {
      const code = readFileSync(f, 'utf8');
      expect(code).not.toMatch(/['"`]#[0-9a-fA-F]{3,8}['"`]/);
      expect(code).not.toMatch(/\brgba?\(/);
      expect(code).not.toMatch(/\bfontSize:\s*\d/);
      expect(code).not.toMatch(/\bborderWidth:\s*\d/);
      expect(code).not.toMatch(/\b(?:padding|margin|gap|borderRadius)[A-Za-z]*:\s*\d/);
    },
  );
});
