// Breaking-change check for the OpenAPI contracts (PV14): compares every contracts/openapi/*.yaml with the same
// file at the latest release tag (`v*`, highest version) using oasdiff, and fails when the change is breaking.
//
//   pnpm contracts:diff            compare against the latest v* tag
//   pnpm contracts:diff v1.2.0     compare against that tag
//
// oasdiff comes from, in this order: a local `oasdiff` binary, or the image `tufin/oasdiff` run by Docker on the
// Linux host (docker in WSL on Windows). With neither, or with no `v*` tag, the check prints why and succeeds:
// it must never block local work; CI has Docker and the tags (fetch-depth 0).
// A spec that did not exist at the tag has nothing to compare with and is reported as new.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dockerArgv, repoPath, root } from './lib/linux-host.mjs';

const MAX_LINES = 60;
const SPEC_DIR = 'contracts/openapi';
const WORK_DIR = 'build/contracts-diff';
const IMAGE = 'tufin/oasdiff';
const TAG = /^v(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** Compares two release tags: numbers by value, a pre-release below its release (semver order). */
export function compareTags(a, b) {
  const [ma, mb] = [TAG.exec(a), TAG.exec(b)];
  for (let i = 1; i <= 3; i += 1) {
    const d = Number(ma[i]) - Number(mb[i]);
    if (d !== 0) return d;
  }
  if (ma[4] === mb[4]) return 0;
  if (ma[4] === undefined) return 1;
  if (mb[4] === undefined) return -1;
  return ma[4] < mb[4] ? -1 : 1;
}

/** The highest `v<major>.<minor>.<patch>[-pre]` tag of a list (lines or names), or null when there is none. */
export function latestReleaseTag(tags) {
  const releases = tags.map((t) => t.trim()).filter((t) => TAG.test(t));
  if (releases.length === 0) return null;
  return releases.sort(compareTags).at(-1);
}

/** The `.yaml` file names of a `git ls-tree --name-only` listing of the spec folder, without the folder. */
export function specNames(listing) {
  return listing
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.endsWith('.yaml'))
    .map((l) => path.posix.basename(l));
}

/** Arguments of `oasdiff` that list breaking changes and exit non-zero for errors (not for warnings). */
export function breakingArgs(base, revision) {
  return ['breaking', '--fail-on', 'ERR', base, revision];
}

/** What a run of oasdiff means: `ok` (exit 0), `breaking` (exit 1 or more with findings) or `error` (no result). */
export function verdict(result) {
  if (result.error || result.status === null)
    return { kind: 'error', text: String(result.error ?? 'killed') };
  const text = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  if (result.status === 0) return { kind: 'ok', text };
  const looksLikeFindings = /^\d+ changes?:|^error\t/m.test(text);
  return { kind: looksLikeFindings ? 'breaking' : 'error', text };
}

/** The runner that is available: a local binary, Docker (on the Linux host), or null. */
function findRunner() {
  const local = spawnSync('oasdiff', ['--version'], { encoding: 'utf8' });
  if (!local.error && local.status === 0) return { name: 'oasdiff', run: runLocal };
  const [cmd, args] = dockerArgv(['run', '--rm', IMAGE, '--version']);
  const docker = spawnSync(cmd, args, { encoding: 'utf8', timeout: 180000 });
  if (!docker.error && docker.status === 0) return { name: `docker ${IMAGE}`, run: runDocker };
  return null;
}

function runLocal(base, revision) {
  return spawnSync('oasdiff', breakingArgs(base, revision), { encoding: 'utf8', cwd: root });
}

function runDocker(base, revision) {
  const mount = `${repoPath()}:/work`;
  const [cmd, args] = dockerArgv([
    'run',
    '--rm',
    '-v',
    mount,
    '-w',
    '/work',
    IMAGE,
    ...breakingArgs(base, revision),
  ]);
  return spawnSync(cmd, args, { encoding: 'utf8', cwd: root, timeout: 300000 });
}

function git(args) {
  return spawnSync('git', args, { encoding: 'utf8', cwd: root });
}

/** Writes each spec as it was at `tag` under build/contracts-diff; returns the names that existed. */
function extractBases(tag) {
  const listing = git(['ls-tree', '--name-only', tag, `${SPEC_DIR}/`]);
  if (listing.status !== 0) return [];
  const dir = path.join(root, WORK_DIR);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return specNames(listing.stdout).filter((name) => {
    const shown = git(['show', `${tag}:${SPEC_DIR}/${name}`]);
    if (shown.status !== 0) return false;
    fs.writeFileSync(path.join(dir, name), shown.stdout);
    return true;
  });
}

/** The output of oasdiff indented under its file name, cut after MAX_LINES lines. */
function indent(text) {
  const lines = text.split('\n');
  const shown = lines.slice(0, MAX_LINES);
  if (lines.length > MAX_LINES)
    shown.push(`... ${lines.length - MAX_LINES} more lines (run oasdiff directly)`);
  return shown.map((l) => `    ${l}`).join('\n');
}

function main(argv) {
  const tags = git(['tag', '--list', 'v*']).stdout ?? '';
  const tag = argv[0] ?? latestReleaseTag(tags.split('\n'));
  if (!tag) {
    console.log(
      'contracts:diff skipped: no release tag v<major>.<minor>.<patch> in this repository.',
    );
    return 0;
  }
  const runner = findRunner();
  if (!runner) {
    console.log(
      `contracts:diff skipped: neither oasdiff nor Docker (image ${IMAGE}) is available here; CI runs it.`,
    );
    return 0;
  }
  const bases = extractBases(tag);
  const current = specNames(fs.readdirSync(path.join(root, SPEC_DIR)).join('\n'));
  let failed = false;
  for (const name of current) {
    if (!bases.includes(name)) {
      console.log(`  ${name}: new since ${tag}, nothing to compare`);
      continue;
    }
    const result = verdict(runner.run(`${WORK_DIR}/${name}`, `${SPEC_DIR}/${name}`));
    console.log(`  ${name}: ${result.kind}${result.text ? `\n${indent(result.text)}` : ''}`);
    failed ||= result.kind !== 'ok';
  }
  console.log(
    `contracts:diff against ${tag} with ${runner.name}: ${failed ? 'FAILED' : 'no breaking changes'}`,
  );
  return failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
