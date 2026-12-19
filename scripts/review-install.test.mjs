// RA02 to RA04: review-install copies skills, agents and commands into a .claude folder and protects local edits.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { collectEntries, planInstall, run } from './review-install.mjs';

let repo;
let target;

function put(root, rel, text) {
  const file = join(root, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

before(() => {
  repo = mkdtempSync(join(tmpdir(), 'review-src-'));
  target = mkdtempSync(join(tmpdir(), 'review-dst-'));
  put(repo, 'skills/review/review-kotlin/SKILL.md', 'skill\n');
  put(repo, 'tools/review/agents/kotlin-linter.md', 'agent\n');
  put(repo, 'tools/review/commands/review.md', 'command\n');
  put(repo, 'tools/review/README.md', 'not installed\n');
});

after(() => {
  rmSync(repo, { recursive: true, force: true });
  rmSync(target, { recursive: true, force: true });
});

test('sources map to the three .claude folders and READMEs are left out', () => {
  assert.deepEqual(
    collectEntries(repo).map((e) => e.dest),
    ['skills/review-kotlin/SKILL.md', 'agents/kotlin-linter.md', 'commands/review.md'],
  );
});

test('--check reports missing copies, install writes them, then check passes', () => {
  assert.equal(run({ repoRoot: repo, targetRoot: target, check: true }).code, 1);
  const first = run({ repoRoot: repo, targetRoot: target });
  assert.equal(first.code, 0);
  assert.equal(readFileSync(join(target, 'agents', 'kotlin-linter.md'), 'utf8'), 'agent\n');
  assert.equal(run({ repoRoot: repo, targetRoot: target, check: true }).code, 0);
});

test('a differing file is refused without --force and replaced with it', () => {
  put(target, 'commands/review.md', 'edited locally\n');
  const refused = run({ repoRoot: repo, targetRoot: target });
  assert.equal(refused.code, 1);
  assert.ok(refused.lines.some((l) => l.includes('commands/review.md')));
  assert.equal(readFileSync(join(target, 'commands', 'review.md'), 'utf8'), 'edited locally\n');
  assert.equal(run({ repoRoot: repo, targetRoot: target, check: true }).code, 1);
  assert.equal(run({ repoRoot: repo, targetRoot: target, force: true }).code, 0);
  assert.equal(readFileSync(join(target, 'commands', 'review.md'), 'utf8'), 'command\n');
});

test('line endings alone do not count as a difference', () => {
  put(target, 'agents/kotlin-linter.md', 'agent\r\n');
  const plan = planInstall(collectEntries(repo), target);
  assert.equal(plan.find((p) => p.dest === 'agents/kotlin-linter.md').status, 'same');
});
