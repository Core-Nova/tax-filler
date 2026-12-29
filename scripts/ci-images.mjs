// The image side of delivery: what to build, which build each environment runs (.github/workflows/images.yml,
// release.yml, promote.yml; scripts/README.md, section "CI"). It reads git and writes deploy/k8s/releases/<env>.json;
// it never talks to a registry, a cluster or GitHub.
//   node scripts/ci-images.mjs plan [--all]               JSON matrix of the images HEAD needs and dev.json does not have
//   node scripts/ci-images.mjs record <dir> <tag>         dev.json: the digests in <dir>/<image>.digest, under <tag>
//   node scripts/ci-images.mjs stage <version>            staging.json from dev.json; fails unless dev.json is HEAD's build
//   node scripts/ci-images.mjs promote                    prod.json from staging.json
//   node scripts/ci-images.mjs list <env>                 `name tag digest` per line, for the workflows
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeAffected } from './ci-affected.mjs';
import { DIGEST, GHCR, SHA_TAG, VERSION, readRelease, releaseText } from './lib/releases.mjs';
import { imageTargets } from './scan-targets.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const releaseFile = (root, env) => join(root, 'deploy/k8s/releases', `${env}.json`);
const imageNames = (root) => imageTargets(root).map((image) => image.name);

/** Files the project graph reacts to only for tests; an image that copies one is found through its Dockerfile. */
const TESTS_ONLY = /^(\.github|docs|deploy|infra|skills)\/|^docker-compose\.yml$/;
/** Folders of projects: their files reach an image through the project graph, not through a broad `COPY libs`. */
const PROJECT_FOLDERS = /^(apps|jurisdictions|libs|packages|services)(\/|$)/;

/** What a Dockerfile copies from the repository outside the project folders, e.g. infra/docker/x.conf. */
export function copiedPaths(dockerfileText) {
  const sources = [];
  for (const [, rest] of dockerfileText.matchAll(/^(?:COPY|ADD)\s+(.+)$/gim)) {
    if (rest.includes('--from=')) continue;
    const words = rest.split(/\s+/).filter((word) => word && !word.startsWith('--'));
    sources.push(...words.slice(0, -1).map((word) => word.replace(/^\.\//, '')));
  }
  return sources.filter((source) => !PROJECT_FOLDERS.test(source));
}

/** The images a list of changed files can change (names): by the project graph, or because the Dockerfile copies one. */
export function imagesFor(root, files) {
  const inGraph = files.filter((file) => file && !TESTS_ONLY.test(file));
  const names = new Set(
    inGraph.length ? computeAffected(root, inGraph).images.map((image) => image.name) : [],
  );
  for (const image of imageTargets(root)) {
    const copied = copiedPaths(readFileSync(join(root, image.dockerfile), 'utf8'));
    if (files.some((file) => copied.some((path) => file === path || file.startsWith(`${path}/`))))
      names.add(image.name);
  }
  return [...names];
}

function git(root, ...args) {
  const options = { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] };
  return execFileSync('git', args, options);
}

/** Changed files between the commit of a tag and HEAD, or null when that commit is not an ancestor of HEAD. */
export function changedSince(root, tag) {
  const commit = tag.replace(/^sha-/, '');
  try {
    git(root, 'merge-base', '--is-ancestor', commit, 'HEAD');
    return git(root, 'diff', '--name-only', commit, 'HEAD').split(/\r?\n/).filter(Boolean);
  } catch {
    return null;
  }
}

/**
 * The images to build: every one whose recorded build is missing, not an ancestor of HEAD, or older than a change
 * that affects it. Comparing with the recorded build (not with the push) means a cancelled or failed run loses nothing.
 */
export function planImages(root, release, changed = (tag) => changedSince(root, tag)) {
  const recorded = release?.images ?? {};
  const affectedBy = new Map(); // tag -> image names, or null for "all"
  for (const { tag } of Object.values(recorded)) {
    if (affectedBy.has(tag)) continue;
    const files = changed(tag);
    affectedBy.set(tag, files && new Set(imagesFor(root, files)));
  }
  return imageTargets(root)
    .filter(({ name }) => affectedBy.get(recorded[name]?.tag)?.has(name) ?? true)
    .map(({ name, dockerfile, target }) => ({ name, dockerfile, target: target ?? '' }));
}

/** dev.json with the new builds put over the recorded ones; images that no longer exist are dropped. */
export function recordBuilds(root, release, tag, digests) {
  if (!SHA_TAG.test(tag)) throw new Error(`tag must look like sha-<12 hex characters>, got ${tag}`);
  const known = new Set(imageNames(root));
  const images = Object.fromEntries(
    Object.entries(release?.images ?? {}).filter(([name]) => known.has(name)),
  );
  for (const [name, digest] of Object.entries(digests)) {
    if (!known.has(name)) throw new Error(`unknown image ${name}`);
    if (!DIGEST.test(digest)) throw new Error(`${name}: not a digest: ${digest}`);
    images[name] = { tag, digest };
  }
  return { registry: GHCR, images };
}

/** `<image>.digest` files of a folder (the artifacts of the build jobs) as {image: digest}. */
export function readDigests(dir) {
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.digest')) : [];
  return Object.fromEntries(
    files.map((f) => [f.replace(/\.digest$/, ''), readFileSync(join(dir, f), 'utf8').trim()]),
  );
}

/** staging.json for a version: exactly what dev.json records, once every image of HEAD has been built. */
export function stageRelease(root, dev, version, plan = planImages(root, dev)) {
  if (!VERSION.test(version)) throw new Error(`version must look like 1.4.0, got ${version}`);
  if (!dev) throw new Error('dev.json does not exist: no image has been pushed yet');
  if (plan.length)
    throw new Error(
      `the tagged commit is not what dev.json records; not built for it: ${plan.map((i) => i.name).join(' ')}. ` +
        'Wait for the images workflow, then tag the newest commit of main.',
    );
  return { registry: dev.registry, version, images: dev.images };
}

/** prod.json: the staging release unchanged, so prod runs the very digests staging was tested with. */
export function promoteRelease(staging, prod) {
  if (!staging?.version) throw new Error('staging.json has no released version to promote');
  if (prod?.version === staging.version) throw new Error(`prod already has ${staging.version}`);
  return staging;
}

const read = (env) => readRelease(releaseFile(repoRoot, env), imageNames(repoRoot));
const write = (env, release) => writeFileSync(releaseFile(repoRoot, env), releaseText(release));

const COMMANDS = {
  plan(option) {
    const release = option === '--all' ? null : read('dev');
    console.log(JSON.stringify(planImages(repoRoot, release)));
  },
  record(dir, tag = '') {
    const digests = readDigests(resolve(dir ?? ''));
    if (!Object.keys(digests).length) throw new Error(`no *.digest file in ${dir}`);
    write('dev', recordBuilds(repoRoot, read('dev'), tag, digests));
  },
  stage(version = '') {
    write('staging', stageRelease(repoRoot, read('dev'), version));
  },
  promote() {
    write('prod', promoteRelease(read('staging'), read('prod')));
  },
  list(env) {
    for (const [name, image] of Object.entries(read(env)?.images ?? {}))
      console.log(name, image.tag, image.digest);
  },
};

function main([command, ...args]) {
  if (!Object.hasOwn(COMMANDS, command ?? ''))
    throw new Error(
      'usage: ci-images.mjs plan [--all] | record <dir> <tag> | stage <version> | promote | list <env>',
    );
  COMMANDS[command](...args);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
