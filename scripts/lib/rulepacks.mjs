// Rule pack releases (PV17). A pack lives in services/tax-engine/src/main/resources/rulepacks/<year>/ (five yaml files,
// version id in questions.yaml). A RELEASED version is copied to <year>/history/<version>/ and its checksum is written
// to <year>/history/manifest.json; both are frozen from then on. The checksum is the one tax-engine computes at run
// time (`PackChecksum.ofYear`): SHA-256 over the pack's own files, each as name, 0 byte, bytes, 0 byte, in name
// order; `history/` and `CHANGELOG.md` are not part of the pack. So the checksum a stored computation carries can be
// found in the manifest and its snapshot opened.
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

export const PACKS_REL = 'services/tax-engine/src/main/resources/rulepacks';
export const GOLDEN_REL = 'services/tax-engine/src/test/resources/golden';
const NOT_PART_OF_PACK = new Set(['CHANGELOG.md']);

/** Names of the files that make up the pack in a folder (the folder's own files, no subfolders, no changelog). */
export function packFileNames(dir) {
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isFile() && !NOT_PART_OF_PACK.has(name))
    .sort();
}

/** Same bytes as tax-engine's `PackChecksum.of`: name, 0, content, 0 for each file in name order. */
export function checksumOfFiles(files) {
  const hash = createHash('sha256');
  for (const [name, bytes] of [...files].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    hash.update(Buffer.from(name, 'utf8'));
    hash.update(Buffer.from([0]));
    hash.update(bytes);
    hash.update(Buffer.from([0]));
  }
  return hash.digest('hex');
}

/** Checksum of the pack files in a folder (a year folder, or a history/<version> snapshot). */
export function checksumOfDir(dir) {
  return checksumOfFiles(packFileNames(dir).map((name) => [name, readFileSync(join(dir, name))]));
}

/** The `version:` of the questions.yaml in a folder. */
export function versionOfDir(dir) {
  const text = readFileSync(join(dir, 'questions.yaml'), 'utf8');
  const match = /^version:\s*['"]?([0-9A-Za-z.-]+)['"]?\s*(?:#.*)?$/m.exec(text);
  if (!match) throw new Error(`no version in ${join(dir, 'questions.yaml')}`);
  return match[1];
}

/** Year folders (four digits) under the rulepacks folder, as numbers. */
export function packYears(root) {
  const base = join(root, PACKS_REL);
  if (!existsSync(base)) return [];
  return readdirSync(base)
    .filter((name) => /^\d{4}$/.test(name) && statSync(join(base, name)).isDirectory())
    .map(Number)
    .sort();
}

export const yearDir = (root, year) => join(root, PACKS_REL, String(year));
export const manifestPath = (root, year) => join(yearDir(root, year), 'history', 'manifest.json');

/** The manifest of a year: `{ versions: { "<version>": "<sha256>" } }`; an empty one when there is none yet. */
export function readManifest(root, year) {
  const file = manifestPath(root, year);
  if (!existsSync(file)) return { versions: {} };
  return parseManifest(readFileSync(file, 'utf8'));
}

/** Parses manifest text; throws on a shape other than `{ versions: { string: 64 hex } }`. */
export function parseManifest(text) {
  const data = JSON.parse(text);
  const versions = data?.versions;
  if (typeof versions !== 'object' || versions === null || Array.isArray(versions))
    throw new Error('manifest has no "versions" object');
  for (const [version, sum] of Object.entries(versions)) {
    if (typeof sum !== 'string' || !/^[0-9a-f]{64}$/.test(sum))
      throw new Error(`manifest checksum of ${version} is not SHA-256 hex`);
  }
  return { versions };
}

/** Manifest text in the form prettier keeps: versions in version order, two spaces, final newline. */
export function manifestText(manifest) {
  const sorted = Object.fromEntries(
    Object.entries(manifest.versions).sort(([a], [b]) => compareVersions(a, b)),
  );
  return JSON.stringify({ versions: sorted }, null, 2) + '\n';
}

/** Orders `2026.0.4` before `2026.0.10` (numeric parts), like `PackVersions.compareVersions`. */
export function compareVersions(a, b) {
  const x = a.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const y = b.split('.').map((p) => Number.parseInt(p, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

/**
 * Snapshots the current pack of a year into history/<version>/ and records its checksum.
 * Returns `{ version, checksum, created }`; `created` is false when that exact content was released before.
 * Refuses (throws) when the version is already released with other content: the fix is a new version id.
 */
export function release(root, year) {
  const dir = yearDir(root, year);
  const version = versionOfDir(dir);
  const checksum = checksumOfDir(dir);
  const manifest = readManifest(root, year);
  const known = manifest.versions[version];
  if (known !== undefined) {
    if (known !== checksum) {
      throw new Error(
        `${year}: version ${version} is already released with different content; give the changed pack a new version`,
      );
    }
    return { version, checksum, created: false };
  }
  const target = join(dir, 'history', version);
  if (existsSync(target))
    throw new Error(`${year}: ${target} exists but ${version} is not in the manifest`);
  mkdirSync(target, { recursive: true });
  for (const name of packFileNames(dir)) cpSync(join(dir, name), join(target, name));
  writeFileSync(
    manifestPath(root, year),
    manifestText({ versions: { ...manifest.versions, [version]: checksum } }),
  );
  return { version, checksum, created: true };
}

/** Snapshot folders of a year's history (`history/<version>/`), as version ids. */
function snapshotVersions(root, year) {
  const history = join(yearDir(root, year), 'history');
  if (!existsSync(history)) return [];
  return readdirSync(history).filter((name) => statSync(join(history, name)).isDirectory());
}

function snapshotProblems(root, year, manifest) {
  const problems = [];
  const present = snapshotVersions(root, year);
  for (const version of present) {
    const dir = join(yearDir(root, year), 'history', version);
    const recorded = manifest.versions[version];
    if (recorded === undefined)
      problems.push(
        `${year}: history/${version} is not in history/manifest.json (run pnpm rulepacks:release)`,
      );
    else if (checksumOfDir(dir) !== recorded)
      problems.push(`${year}: released version ${version} was changed after its release`);
    if (existsSync(join(dir, 'questions.yaml')) && versionOfDir(dir) !== version) {
      problems.push(`${year}: history/${version}/questions.yaml says version ${versionOfDir(dir)}`);
    }
  }
  for (const version of Object.keys(manifest.versions)) {
    if (!present.includes(version))
      problems.push(`${year}: manifest lists ${version} but history/${version} is missing`);
  }
  return problems;
}

function currentProblems(root, year, manifest) {
  const dir = yearDir(root, year);
  const version = versionOfDir(dir);
  const recorded = manifest.versions[version];
  if (recorded !== undefined && recorded !== checksumOfDir(dir)) {
    return [
      `${year}: the current pack ${version} differs from the released ${version}; give the changed pack a new version`,
    ];
  }
  return [];
}

function baseProblems(year, manifest, base) {
  const problems = [];
  for (const [version, sum] of Object.entries(base?.versions ?? {})) {
    if (manifest.versions[version] !== sum)
      problems.push(`${year}: the released checksum of ${version} differs from the base commit`);
  }
  return problems;
}

/**
 * Everything wrong with the released versions: a snapshot that is not in the manifest, changed or missing; the
 * current version released with other content; a checksum that differs from the one in the base commit.
 * `baseManifestOf(year)` returns the manifest object of the base commit, or null when there was none.
 */
export function verify(root, baseManifestOf = () => null) {
  const problems = [];
  for (const year of packYears(root)) {
    let manifest;
    try {
      manifest = readManifest(root, year);
    } catch (error) {
      problems.push(`${year}: history/manifest.json is not valid: ${error.message}`);
      continue;
    }
    problems.push(
      ...snapshotProblems(root, year, manifest),
      ...currentProblems(root, year, manifest),
    );
    problems.push(...baseProblems(year, manifest, baseManifestOf(year)));
  }
  return problems;
}

const GOLDEN_FILE = new RegExp(`^${GOLDEN_REL}/(\\d{4})/[^/]+\\.yaml$`);

/**
 * A golden case that was changed or deleted needs a changelog entry for its year in the same change.
 * `changes` is `[{ status, path }]` as `git diff --name-status` gives them (A, M, D); a new case is not a change of
 * an existing result and needs none.
 */
export function goldenChangelogProblems(changes) {
  const years = new Set();
  for (const { status, path } of changes) {
    const match = GOLDEN_FILE.exec(path);
    if (match && (status === 'M' || status === 'D')) years.add(match[1]);
  }
  const touched = new Set(changes.map((c) => c.path));
  return [...years].sort().flatMap((year) => {
    const changelog = `${PACKS_REL}/${year}/CHANGELOG.md`;
    return touched.has(changelog)
      ? []
      : [`${year}: a golden case changed but ${changelog} was not changed in the same change`];
  });
}
