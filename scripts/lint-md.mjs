// Markdown lint (CE08): markdownlint-cli2 on every tracked *.md, run on this machine (the Linux host has no node).
// The tool is a root devDependency (markdownlint-cli2, added by the owner: see the not-installed message);
// config in .markdownlint-cli2.jsonc.
// Usage: node scripts/lint-md.mjs [--update]   (pnpm lint:md)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { root, runLint, trackedFiles } from './lib/file-lint.mjs';

export const isMarkdown = (f) => f.endsWith('.md');

/** markdownlint-cli2 prints `file:line[:col] MDxxx/name message`. */
export const fileOf = (line) => /^(.+?):\d+(?::\d+)? (?:error )?MD\d+/.exec(line)?.[1] ?? null;

const bin = join(root, 'node_modules', 'markdownlint-cli2', 'markdownlint-cli2-bin.mjs');

function runLocal(args) {
  const res = spawnSync(process.execPath, [bin, ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  return `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
}

export const spec = {
  name: 'md',
  tool: 'markdownlint-cli2',
  hint: 'add it once: pnpm add -D -w markdownlint-cli2, then pnpm install',
  toolPresent: () => existsSync(bin),
  files: () => trackedFiles(isMarkdown),
  command: (files) => files,
  runner: runLocal,
  fileOf,
};

if (process.argv[1]?.endsWith('lint-md.mjs')) process.exit(runLint(spec, process.argv.slice(2)));
