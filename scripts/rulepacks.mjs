// Rule pack versions are reproducible (PV17). Commands, from the repository root:
//   node scripts/rulepacks.mjs release [BG/2026 ...] snapshot the current pack into history/<version>/ and the manifest
//                                                   (a bare year means the default country, BG; none: every pack)
//   node scripts/rulepacks.mjs check                released versions unchanged, current version not released with other content;
//                                                   also the test packs (CY21, TEST_PACKS_REL: the fictional country XT),
//                                                   and no fictional country among the real packs
//   node scripts/rulepacks.mjs golden               a changed golden case needs a changelog entry (see below)
//   node scripts/rulepacks.mjs flatten [XT/2027 ...] CY08: writes the flat bundle of every pack with an overlay/ (its
//                                                   `extends:` resolved; real and test packs; none named: all); `check`
//                                                   fails while one is out of date, `release` refuses it
// pnpm: rulepacks:release, rulepacks:check, rulepacks:golden, rulepacks:flatten (both checks run in `pnpm lint`).
// Base of the comparisons: `git merge-base HEAD main` (then origin/main), else HEAD. Details: services/tax-engine/README.md.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  GOLDEN_REL,
  PACKS_REL,
  TEST_PACK_RELS,
  fictionalPackProblems,
  goldenChangelogProblems,
  isFictionalCountry,
  keyLabel,
  legacyManifestRel,
  manifestRel,
  packKeys,
  parseKey,
  parseManifest,
  release,
  verify,
  writeFlat,
} from './lib/rulepacks.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function git(args) {
  return execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

/** The commit changes are compared with: the merge base with main, or HEAD when there is no main. */
function baseRef() {
  for (const branch of ['main', 'origin/main']) {
    try {
      const base = git(['merge-base', 'HEAD', branch]).trim();
      if (base) return base;
    } catch {
      // no such branch here: try the next one
    }
  }
  return 'HEAD';
}

/** The manifest at one path in the base commit, or null when the commit has no such file. */
function manifestAt(ref, path) {
  try {
    return parseManifest(git(['show', `${ref}:${path}`]));
  } catch {
    return null;
  }
}

/**
 * The manifest of a pack as the base commit has it, or null. A base from before CY02 kept a BG pack in
 * rulepacks/<year>/: that manifest is the same release (the checksum does not depend on the folder), so it is compared.
 */
function baseManifestOf(ref, key) {
  const legacy = legacyManifestRel(key);
  return manifestAt(ref, manifestRel(key)) ?? (legacy ? manifestAt(ref, legacy) : null);
}

/**
 * `[{ status, path }]` of tracked files that differ between the base and the working tree. Only a move with the same
 * bytes counts as a rename (R, with the new path); a moved and changed file is a delete and an add.
 */
function changesSince(ref) {
  const out = git([
    'diff',
    '--name-status',
    '--find-renames=100%',
    ref,
    '--',
    GOLDEN_REL,
    PACKS_REL,
    ...TEST_PACK_RELS,
  ]);
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [status, path, renamedTo] = line.split('\t');
      return { status: status[0], path: renamedTo ?? path };
    });
}

function report(problems, ok) {
  if (problems.length === 0) {
    console.log(ok);
    return 0;
  }
  for (const problem of problems) console.error(`rulepacks: ${problem}`);
  return 1;
}

function runRelease(args) {
  const keys = args.length > 0 ? args.map(parseKey) : packKeys(ROOT);
  const fictional = keys.filter((key) => isFictionalCountry(key.country));
  if (fictional.length > 0) {
    console.error(
      `rulepacks: ${fictional.map(keyLabel).join(', ')}: a fictional test country is never released`,
    );
    return 1;
  }
  for (const key of keys) {
    const { version, checksum, created } = release(ROOT, key);
    console.log(
      `${keyLabel(key)}: ${version} ${created ? 'released' : 'was already released'} (${checksum})`,
    );
  }
  return 0;
}

/** Every pack, real and test, or the named ones (a named key is looked for among the real packs, then the test packs). */
function allOrNamed(args) {
  const all = [...packKeys(ROOT), ...TEST_PACK_RELS.flatMap((rel) => packKeys(ROOT, rel))];
  if (args.length === 0) return all;
  return args.map((arg) => {
    const wanted = keyLabel(parseKey(arg));
    const found = all.find((key) => keyLabel(key) === wanted);
    if (!found) throw new Error(`no pack ${wanted}`);
    return found;
  });
}

function runFlatten(args) {
  for (const key of allOrNamed(args)) {
    const written = writeFlat(ROOT, key);
    if (written) console.log(`${keyLabel(key)}: flat bundle written (${written.length} files)`);
  }
  return 0;
}

const [command, ...args] = process.argv.slice(2);
let code;
if (command === 'release') {
  code = runRelease(args);
} else if (command === 'check') {
  const ref = baseRef();
  code = report(
    [...verify(ROOT, (key) => baseManifestOf(ref, key)), ...fictionalPackProblems(ROOT)],
    'rulepacks: released versions are unchanged',
  );
} else if (command === 'flatten') {
  code = runFlatten(args);
} else if (command === 'golden') {
  code = report(
    goldenChangelogProblems(changesSince(baseRef())),
    'rulepacks: golden cases and changelogs agree',
  );
} else {
  console.error(
    'usage: node scripts/rulepacks.mjs release [BG/2026 ...] | check | golden | flatten [XT/2027 ...]',
  );
  code = 2;
}
process.exit(code);
