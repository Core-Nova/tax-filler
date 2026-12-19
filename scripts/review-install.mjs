#!/usr/bin/env node
// RA02 to RA04: installs the committed review skills, agents and the /review command into the local, uncommitted
// .claude/ folder (copies, not links: symlinks need extra rights on Windows). Sources:
//   skills/review/<name>/SKILL.md      -> .claude/skills/<name>/SKILL.md
//   tools/review/agents/<agent>.md     -> .claude/agents/<agent>.md
//   tools/review/commands/<cmd>.md     -> .claude/commands/<cmd>.md
// Usage: pnpm review:install [--force] [--check]
//   (none)   copy what is new, leave identical files alone, refuse to overwrite a file that differs
//   --force  overwrite files that differ
//   --check  change nothing; exit 1 when an installed copy is missing or differs from its source
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS_DIR = join('skills', 'review');
const AGENTS_DIR = join('tools', 'review', 'agents');
const COMMANDS_DIR = join('tools', 'review', 'commands');

const lf = (text) => text.replaceAll('\r\n', '\n');

function markdownIn(dir) {
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.md'))
        .sort()
    : [];
}

/** The files to install: `dest` is relative to the .claude folder, `content` the source text. */
export function collectEntries(repoRoot) {
  const entries = [];
  const skillsRoot = join(repoRoot, SKILLS_DIR);
  const skillDirs = existsSync(skillsRoot) ? readdirSync(skillsRoot).sort() : [];
  for (const name of skillDirs) {
    const file = join(skillsRoot, name, 'SKILL.md');
    if (existsSync(file))
      entries.push({ dest: `skills/${name}/SKILL.md`, content: readFileSync(file, 'utf8') });
  }
  for (const [dir, kind] of [
    [AGENTS_DIR, 'agents'],
    [COMMANDS_DIR, 'commands'],
  ]) {
    for (const f of markdownIn(join(repoRoot, dir)))
      entries.push({ dest: `${kind}/${f}`, content: readFileSync(join(repoRoot, dir, f), 'utf8') });
  }
  return entries;
}

/** Status of each entry against the target folder: new, same (ignoring line endings) or differs. */
export function planInstall(entries, targetRoot) {
  return entries.map(({ dest, content }) => {
    const file = join(targetRoot, dest);
    if (!existsSync(file)) return { dest, content, status: 'new' };
    const same = lf(readFileSync(file, 'utf8')) === lf(content);
    return { dest, content, status: same ? 'same' : 'differs' };
  });
}

/** Applies a plan: writes new files, and differing ones only with force. Returns what was written and refused. */
export function applyPlan(plan, targetRoot, force) {
  const written = [];
  const refused = [];
  for (const { dest, content, status } of plan) {
    if (status === 'same') continue;
    if (status === 'differs' && !force) {
      refused.push(dest);
      continue;
    }
    const file = join(targetRoot, dest);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    written.push(dest);
  }
  return { written, refused };
}

/** The whole operation, returning the exit code and the lines to print. */
export function run({ repoRoot, targetRoot, force = false, check = false }) {
  const plan = planInstall(collectEntries(repoRoot), targetRoot);
  if (plan.length === 0) return { code: 1, lines: ['review:install: no sources found'] };
  const stale = plan.filter((p) => p.status !== 'same');
  if (check) {
    const lines = stale.map((p) => `${p.status === 'new' ? 'missing' : 'differs'}: ${p.dest}`);
    lines.push(
      stale.length === 0
        ? `review:install: ${plan.length} installed copies are current`
        : 'review:install: run pnpm review:install (add --force to overwrite)',
    );
    return { code: stale.length === 0 ? 0 : 1, lines };
  }
  const { written, refused } = applyPlan(plan, targetRoot, force);
  const lines = written.map((d) => `installed: ${d}`);
  lines.push(...refused.map((d) => `refused (differs, use --force): ${d}`));
  lines.push(`review:install: ${written.length} written, ${plan.length - stale.length} unchanged`);
  return { code: refused.length === 0 ? 0 : 1, lines };
}

function main(argv) {
  const known = new Set(['--force', '--check']);
  const unknown = argv.filter((a) => !known.has(a));
  if (unknown.length > 0) {
    console.error(`review:install: unknown argument ${unknown.join(' ')}`);
    return 2;
  }
  const { code, lines } = run({
    repoRoot: ROOT,
    targetRoot: join(ROOT, '.claude'),
    force: argv.includes('--force'),
    check: argv.includes('--check'),
  });
  for (const line of lines) console.log(line);
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}
