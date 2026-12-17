// Rule pack releases (PV17). A pack lives in services/tax-engine/src/main/resources/rulepacks/<country>/<year>/ (CY02:
// keyed by ISO country and tax year; the yaml files, version id in questions.yaml, header in pack.yaml). A RELEASED
// version is copied to <country>/<year>/history/<version>/ and its checksum is written to
// <country>/<year>/history/manifest.json; both are frozen from then on. The checksum is the one tax-engine computes at
// run time (`PackChecksum.of(PackKey)`): SHA-256 over the pack's own files, each as name, 0 byte, bytes, 0 byte, in
// name order; a name is the path inside the pack folder with `/` (the scanner templates of CY13 are in subfolders:
// `templates/<doc_type>/<layout>.yaml`). `history/` and `CHANGELOG.md` are not part of the pack, and the folder is not
// part of it either, so moving a pack (rulepacks/2026 to rulepacks/BG/2026) keeps every released checksum. So the
// checksum a stored computation carries can be found in the manifest and its snapshot opened.
//
// A "key" below is `{ country, year }`; `keyLabel` writes it as BG/2026. A key of a test pack (CY21: the fictional
// country XT, whose pack lives in its test-only adapter module, TEST_PACKS_REL) also carries `rel`, the folder its
// packs are in; `check` verifies those packs like the real ones, `release` never touches them.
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
import { dirname, join } from 'node:path';

export const PACKS_REL = 'services/tax-engine/src/main/resources/rulepacks';
/**
 * Packs of fictional test countries (CY21): on the class path of the tests only, never in an image or a real listing.
 * Checked by `check` (header, released snapshots) like real packs; `release` takes real packs only.
 */
export const TEST_PACKS_REL = 'jurisdictions/xt/src/main/resources/rulepacks';
/** ISO 3166-1 alpha-2 codes left to users (AA, QM to QZ, XA to XZ, ZZ): only fictional test countries use them. */
const FICTIONAL_COUNTRY = /^(AA|Q[M-Z]|X[A-Z]|ZZ)$/;
export const isFictionalCountry = (country) => FICTIONAL_COUNTRY.test(country);
export const GOLDEN_REL = 'services/tax-engine/src/test/resources/golden';
const NOT_PART_OF_PACK = new Set(['CHANGELOG.md', 'history']);
/** The country a pack without one means: the layout before CY02 (rulepacks/<year>) and the year-only API. */
export const DEFAULT_COUNTRY = 'BG';
export const HEADER_FILE = 'pack.yaml';

/** `{ country, year }` with the year as a number; a pack outside the real packs folder also has `rel`. */
export const packKey = (country, year, rel = PACKS_REL) =>
  rel === PACKS_REL ? { country, year: Number(year) } : { country, year: Number(year), rel };
/** The folder (relative to the repository) the packs of a key are in. */
export const relOf = (key) => key.rel ?? PACKS_REL;
export const keyLabel = (key) => `${key.country}/${key.year}`;

/** `BG/2026`, or a bare `2026` meaning the default country; throws on anything else. */
export function parseKey(text) {
  const match = /^(?:([A-Z]{2})\/)?(\d{4})$/.exec(String(text));
  if (!match) throw new Error(`not a pack key (BG/2026 or 2026): ${text}`);
  return packKey(match[1] ?? DEFAULT_COUNTRY, match[2]);
}

/**
 * Names of the files that make up the pack in a folder: paths inside it with `/`, subfolders included (CY13:
 * `templates/...`), without `history/` and `CHANGELOG.md` at the top (as tax-engine's `PackChecksum.isPackFile`).
 */
export function packFileNames(dir, prefix = '') {
  return readdirSync(join(dir, prefix))
    .filter((name) => prefix !== '' || !NOT_PART_OF_PACK.has(name))
    .flatMap((name) => {
      const rel = prefix === '' ? name : `${prefix}/${name}`;
      return statSync(join(dir, rel)).isDirectory() ? packFileNames(dir, rel) : [rel];
    })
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

/** A top-level scalar (`name: value`, quotes and a trailing comment dropped) of a yaml text, or undefined. */
export function topScalar(text, name) {
  const match = new RegExp(`^${name}:\\s*['"]?([^'"#\\n]*?)['"]?\\s*(?:#.*)?$`, 'm').exec(text);
  return match ? match[1].trim() : undefined;
}

/** The `version:` of the questions.yaml in a folder. */
export function versionOfDir(dir) {
  const version = topScalar(readFileSync(join(dir, 'questions.yaml'), 'utf8'), 'version');
  if (!version || !/^[0-9A-Za-z.-]+$/.test(version))
    throw new Error(`no version in ${join(dir, 'questions.yaml')}`);
  return version;
}

const isDir = (path) => statSync(path).isDirectory();

/** Pack folders `rulepacks/<CC>/<YYYY>` (under `rel`, the real packs by default) as keys, in country then year order. */
export function packKeys(root, rel = PACKS_REL) {
  const base = join(root, rel);
  if (!existsSync(base)) return [];
  return readdirSync(base)
    .filter((cc) => /^[A-Z]{2}$/.test(cc) && isDir(join(base, cc)))
    .sort()
    .flatMap((cc) =>
      readdirSync(join(base, cc))
        .filter((year) => /^\d{4}$/.test(year) && isDir(join(base, cc, year)))
        .sort()
        .map((year) => packKey(cc, year, rel)),
    );
}

/** Year folders straight under rulepacks/ (the layout before CY02): each one is a problem. */
export function legacyYearFolders(root) {
  const base = join(root, PACKS_REL);
  if (!existsSync(base)) return [];
  return readdirSync(base).filter((name) => /^\d{4}$/.test(name) && isDir(join(base, name)));
}

export const packDir = (root, key) => join(root, relOf(key), key.country, String(key.year));
export const manifestRel = (key) => `${relOf(key)}/${keyLabel(key)}/history/manifest.json`;
/** Where the manifest of a default-country pack was before CY02, for comparing with a base commit from before the move. */
export const legacyManifestRel = (key) =>
  key.country === DEFAULT_COUNTRY && relOf(key) === PACKS_REL
    ? `${PACKS_REL}/${key.year}/history/manifest.json`
    : null;
export const manifestPath = (root, key) => join(packDir(root, key), 'history', 'manifest.json');

/** The manifest of a pack: `{ versions: { "<version>": "<sha256>" } }`; an empty one when there is none yet. */
export function readManifest(root, key) {
  const file = manifestPath(root, key);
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
 * Snapshots the current pack into history/<version>/ and records its checksum.
 * Returns `{ version, checksum, created }`; `created` is false when that exact content was released before.
 * Refuses (throws) when the version is already released with other content: the fix is a new version id.
 */
export function release(root, key) {
  const dir = packDir(root, key);
  const label = keyLabel(key);
  const version = versionOfDir(dir);
  const checksum = checksumOfDir(dir);
  const manifest = readManifest(root, key);
  const known = manifest.versions[version];
  if (known !== undefined) {
    if (known !== checksum) {
      throw new Error(
        `${label}: version ${version} is already released with different content; give the changed pack a new version`,
      );
    }
    return { version, checksum, created: false };
  }
  const target = join(dir, 'history', version);
  if (existsSync(target))
    throw new Error(`${label}: ${target} exists but ${version} is not in the manifest`);
  mkdirSync(target, { recursive: true });
  for (const name of packFileNames(dir)) {
    mkdirSync(dirname(join(target, name)), { recursive: true });
    cpSync(join(dir, name), join(target, name));
  }
  writeFileSync(
    manifestPath(root, key),
    manifestText({ versions: { ...manifest.versions, [version]: checksum } }),
  );
  return { version, checksum, created: true };
}

/** Snapshot folders of a pack's history (`history/<version>/`), as version ids. */
function snapshotVersions(root, key) {
  const history = join(packDir(root, key), 'history');
  if (!existsSync(history)) return [];
  return readdirSync(history).filter((name) => isDir(join(history, name)));
}

function snapshotProblems(root, key, manifest) {
  const problems = [];
  const label = keyLabel(key);
  const present = snapshotVersions(root, key);
  for (const version of present) {
    const dir = join(packDir(root, key), 'history', version);
    const recorded = manifest.versions[version];
    if (recorded === undefined)
      problems.push(
        `${label}: history/${version} is not in history/manifest.json (run pnpm rulepacks:release)`,
      );
    else if (checksumOfDir(dir) !== recorded)
      problems.push(`${label}: released version ${version} was changed after its release`);
    if (existsSync(join(dir, 'questions.yaml')) && versionOfDir(dir) !== version) {
      problems.push(
        `${label}: history/${version}/questions.yaml says version ${versionOfDir(dir)}`,
      );
    }
  }
  for (const version of Object.keys(manifest.versions)) {
    if (!present.includes(version))
      problems.push(`${label}: manifest lists ${version} but history/${version} is missing`);
  }
  return problems;
}

function currentProblems(root, key, manifest) {
  const dir = packDir(root, key);
  const version = versionOfDir(dir);
  const recorded = manifest.versions[version];
  if (recorded !== undefined && recorded !== checksumOfDir(dir)) {
    return [
      `${keyLabel(key)}: the current pack ${version} differs from the released ${version}; give the changed pack a new version`,
    ];
  }
  return [];
}

const HEADER_FIELDS = [
  'country',
  'year',
  'version',
  'currency',
  'languages',
  'deadline',
  'adapter',
  'extends',
];

/**
 * The header (`pack.yaml`, CY02) exists, has every field, and agrees with its folder and with questions.yaml (the
 * same check tax-engine makes at start, `PackHeader.requireMatches`; field formats are checked there).
 */
export function headerProblems(root, key) {
  const dir = packDir(root, key);
  const label = keyLabel(key);
  const file = join(dir, HEADER_FILE);
  if (!existsSync(file)) return [`${label}: ${HEADER_FILE} is missing`];
  const header = readFileSync(file, 'utf8');
  const questions = readFileSync(join(dir, 'questions.yaml'), 'utf8');
  const problems = HEADER_FIELDS.filter((name) => !new RegExp(`^${name}:`, 'm').test(header)).map(
    (name) => `${label}: ${HEADER_FILE} has no ${name}`,
  );
  const expected = {
    country: key.country,
    year: String(key.year),
    version: topScalar(questions, 'version'),
    currency: topScalar(questions, 'currency'),
  };
  for (const [name, want] of Object.entries(expected)) {
    const got = topScalar(header, name);
    if (got !== undefined && got !== want)
      problems.push(`${label}: ${HEADER_FILE} says ${name} ${got}, expected ${want}`);
  }
  return problems;
}

function baseProblems(key, manifest, base) {
  const problems = [];
  for (const [version, sum] of Object.entries(base?.versions ?? {})) {
    if (manifest.versions[version] !== sum)
      problems.push(
        `${keyLabel(key)}: the released checksum of ${version} differs from the base commit`,
      );
  }
  return problems;
}

function packProblems(root, key, baseManifestOf) {
  let manifest;
  try {
    manifest = readManifest(root, key);
  } catch (error) {
    return [`${keyLabel(key)}: history/manifest.json is not valid: ${error.message}`];
  }
  return [
    ...headerProblems(root, key),
    ...snapshotProblems(root, key, manifest),
    ...currentProblems(root, key, manifest),
    ...baseProblems(key, manifest, baseManifestOf(key)),
  ];
}

/**
 * Everything wrong with the packs and their released versions: a year folder in the old layout; a missing or wrong
 * header; a snapshot that is not in the manifest, changed or missing; the current version released with other
 * content; a checksum that differs from the one in the base commit.
 * `baseManifestOf(key)` returns the manifest object of the base commit, or null when there was none (for a BG pack
 * the caller also looks at the path before CY02, so the move is compared as the same release).
 */
export function verify(root, baseManifestOf = () => null) {
  const legacy = legacyYearFolders(root).map(
    (year) =>
      `${PACKS_REL}/${year} is in the layout before CY02; move it to ${PACKS_REL}/<country>/${year} (git mv)`,
  );
  const keys = [...packKeys(root), ...packKeys(root, TEST_PACKS_REL)];
  return [...legacy, ...keys.flatMap((key) => packProblems(root, key, baseManifestOf))];
}

/**
 * A fictional test country (XT) among the real packs, or a real country among the test packs (CY21): the real packs
 * are what images and pack listings hold, so a test country must never be there.
 */
export function fictionalPackProblems(root) {
  const inReal = packKeys(root)
    .filter((key) => isFictionalCountry(key.country))
    .map(
      (key) =>
        `${keyLabel(key)} is a fictional test country; its pack belongs in ${TEST_PACKS_REL}`,
    );
  const inTest = packKeys(root, TEST_PACKS_REL)
    .filter((key) => !isFictionalCountry(key.country))
    .map(
      (key) => `${keyLabel(key)} is not a fictional test country; its pack belongs in ${PACKS_REL}`,
    );
  return [...inReal, ...inTest];
}

/** `golden/<CC>/<YYYY>/<case>.yaml`, or `golden/<YYYY>/<case>.yaml` from before CY02 (the default country). */
const GOLDEN_FILE = new RegExp(`^${GOLDEN_REL}/(?:([A-Z]{2})/)?(\\d{4})/[^/]+\\.yaml$`);

/**
 * A golden case that was changed or deleted needs a changelog entry for its pack in the same change.
 * `changes` is `[{ status, path }]` as `git diff --name-status --find-renames=100%` gives them (A, M, D, R with the new
 * path): a new case is not a change of an existing result and needs none, and neither is a case moved with the same
 * bytes (R, such as golden/2026 to golden/BG/2026). A case moved and changed shows as D and A, and needs an entry.
 */
export function goldenChangelogProblems(changes) {
  const labels = new Set();
  for (const { status, path } of changes) {
    const match = GOLDEN_FILE.exec(path);
    if (match && (status === 'M' || status === 'D'))
      labels.add(`${match[1] ?? DEFAULT_COUNTRY}/${match[2]}`);
  }
  const touched = new Set(changes.map((c) => c.path));
  return [...labels].sort().flatMap((label) => {
    const changelog = `${isFictionalCountry(label.slice(0, 2)) ? TEST_PACKS_REL : PACKS_REL}/${label}/CHANGELOG.md`;
    return touched.has(changelog)
      ? []
      : [`${label}: a golden case changed but ${changelog} was not changed in the same change`];
  });
}
