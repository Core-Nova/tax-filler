import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

/**
 * The static import graph of the app's source, as the web bundler follows it: `import ... from './x'`, `export ...
 * from` and side-effect imports, not `import type` and not `import()` (a lazy import starts its own chunk). Used by
 * the tests that check what the first load carries (MB07).
 */
const EXTENSIONS = [
  '.web.tsx',
  '.web.ts',
  '.tsx',
  '.ts',
  '/index.web.tsx',
  '/index.tsx',
  '/index.ts',
];
const STATIC_IMPORT = /^(?:import|export)\s+(?!type\s)(?:[^'";]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm;

function resolveImport(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  if (existsSync(base) && statSync(base).isFile()) return base;
  for (const ext of EXTENSIONS) if (existsSync(base + ext)) return base + ext;
  return null;
}

/** What each file imports, kept: the sources do not change while a test file runs. */
const known = new Map<string, string[]>();

/** The project files [file] imports statically. */
export function staticImports(file: string): string[] {
  const kept = known.get(file);
  if (kept) return kept;
  const code = readFileSync(file, 'utf8');
  const found: string[] = [];
  for (const m of code.matchAll(STATIC_IMPORT)) {
    const target = resolveImport(file, m[1]!);
    if (target) found.push(target);
  }
  known.set(file, found);
  return found;
}

/** Every file reachable from [roots] through static imports, the roots included. */
export function reachable(roots: string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [...roots];
  while (stack.length > 0) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    stack.push(...staticImports(file));
  }
  return seen;
}

/** The source files under [dir], recursively. */
export function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

/** [file] relative to [root], with forward slashes. */
export function posix(root: string, file: string): string {
  return relative(root, file).replace(/\\/g, '/');
}
