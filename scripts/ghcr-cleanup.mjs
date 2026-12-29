// S19: removes old image builds from GHCR (.github/workflows/registry-cleanup.yml, weekly).
//   node scripts/ghcr-cleanup.mjs [--apply] [--keep 30]      without --apply it only prints what it would delete
// Kept: the newest 30 builds (tags sha-*) of each image, every release (1.4.0), every digest a file of
// deploy/k8s/releases names, the build cache, any tag it does not know, everything younger than 7 days, and what belongs
// to a kept image (the platform and SBOM manifests of its index, its signatures). A manifest that cannot be read stops the
// run before anything of that image is deleted. Env: GITHUB_TOKEN (packages: write).
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GHCR, SHA_TAG, readRelease } from './lib/releases.mjs';
import { imageTargets } from './scan-targets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DAY = 24 * 60 * 60 * 1000;
export const MIN_AGE_DAYS = 7;
const SIGNATURE_TAG = /^sha256-([0-9a-f]{64})(\.[a-z]+)?$/;
const MANIFEST_TYPES = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

const signatureSubject = (tag) => SIGNATURE_TAG.exec(tag)?.[1];
const isBuildOnly = (version) =>
  version.tags.length > 0 && version.tags.every((tag) => SHA_TAG.test(tag));
const isSignature = (version) => version.tags.length > 0 && version.tags.every(signatureSubject);

/** The versions kept for their own sake: releases, unknown tags, pinned or young ones, and the newest `keep` builds. */
function rootVersions(versions, { keep, pinned, now }) {
  const builds = versions
    .filter((v) => v.tags.some((tag) => SHA_TAG.test(tag)))
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  const newest = new Set(builds.slice(0, keep).map((v) => v.digest));
  return versions.filter((v) => {
    if (newest.has(v.digest) || pinned.has(v.digest)) return true;
    if (now - Date.parse(v.created) < MIN_AGE_DAYS * DAY) return true;
    return v.tags.length > 0 && !isBuildOnly(v) && !isSignature(v);
  });
}

/** Marks a version as kept, with the manifests its index lists (platforms, SBOM). */
async function keepWithChildren(version, kept, manifest) {
  kept.add(version.digest);
  const { manifests = [] } = await manifest(version.digest);
  for (const child of manifests) kept.add(child.digest);
}

/** True when an untagged version is a signature stored as a referrer (its `subject`) of a kept image. */
async function refersToKept(version, kept, manifest) {
  if (version.tags.length) return false;
  const { subject } = await manifest(version.digest);
  return Boolean(subject) && kept.has(subject.digest);
}

/**
 * The versions of one image to delete. `versions`: [{id, digest, tags, created}]; `manifest(digest)` resolves to the
 * manifest JSON and must reject when it cannot be read.
 */
export async function versionsToDelete(versions, manifest, options = {}) {
  const { keep = 30, pinned = new Set(), now = Date.now() } = options;
  const kept = new Set();
  for (const version of rootVersions(versions, { keep, pinned, now }))
    await keepWithChildren(version, kept, manifest);
  for (const version of versions.filter(isSignature)) {
    if (version.tags.some((tag) => kept.has(`sha256:${signatureSubject(tag)}`)))
      await keepWithChildren(version, kept, manifest);
  }
  const doomed = [];
  for (const version of versions.filter((v) => !kept.has(v.digest)))
    if (!(await refersToKept(version, kept, manifest))) doomed.push(version);
  return doomed;
}

/** Every digest a release file names, for one image. */
export function pinnedDigests(name, dir = join(root, 'deploy/k8s/releases')) {
  const names = imageTargets(root).map((image) => image.name);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  return new Set(
    files.map((f) => readRelease(join(dir, f), names)?.images[name]?.digest).filter(Boolean),
  );
}

async function request(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok && response.status !== 404)
    throw new Error(`${options.method ?? 'GET'} ${new URL(url).pathname}: HTTP ${response.status}`);
  return response;
}

const [HOST, OWNER, ...REPO] = GHCR.split('/');

/** The two GitHub interfaces the clean-up uses: the packages API and the registry's manifests. */
export class GitHubPackages {
  constructor(token) {
    this.token = token;
    this.headers = { Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' };
  }

  versionsUrl(name) {
    const image = encodeURIComponent([...REPO, name].join('/'));
    return `https://api.github.com/orgs/${OWNER}/packages/container/${image}/versions`;
  }

  /** All versions of an image; none when the image was never pushed. */
  async versions(name) {
    const all = [];
    for (let page = 1; ; page++) {
      const url = `${this.versionsUrl(name)}?per_page=100&page=${page}`;
      const response = await request(url, { headers: this.headers });
      if (response.status === 404) return all;
      const batch = await response.json();
      for (const v of batch)
        all.push({
          id: v.id,
          digest: v.name,
          tags: v.metadata.container.tags,
          created: v.created_at,
        });
      if (batch.length < 100) return all;
    }
  }

  /** A function that reads the manifests of one image, each once. */
  async manifestReader(name) {
    const repository = [OWNER, ...REPO, name].join('/');
    const basic = Buffer.from(`token:${this.token}`).toString('base64');
    const login = await request(
      `https://${HOST}/token?service=${HOST}&scope=repository:${repository}:pull`,
      { headers: { Authorization: `Basic ${basic}` } },
    );
    if (!login.ok) throw new Error(`${name}: no access to the registry`);
    const headers = {
      Authorization: `Bearer ${(await login.json()).token}`,
      Accept: MANIFEST_TYPES,
    };
    const cache = new Map();
    return async (digest) => {
      if (cache.has(digest)) return cache.get(digest);
      const response = await request(`https://${HOST}/v2/${repository}/manifests/${digest}`, {
        headers,
      });
      if (!response.ok) throw new Error(`${name}@${digest}: manifest not found`);
      cache.set(digest, await response.json());
      return cache.get(digest);
    };
  }

  async remove(name, id) {
    const url = `${this.versionsUrl(name)}/${id}`;
    const response = await request(url, { method: 'DELETE', headers: this.headers });
    if (!response.ok) throw new Error(`${name}: version ${id} was not deleted`);
  }
}

async function cleanImage(client, name, { apply, keep }) {
  const versions = await client.versions(name);
  if (!versions.length) return;
  const manifest = await client.manifestReader(name);
  const doomed = await versionsToDelete(versions, manifest, { keep, pinned: pinnedDigests(name) });
  console.log(
    `${name}: ${versions.length} versions, ${apply ? 'deleting' : 'would delete'} ${doomed.length}`,
  );
  for (const version of doomed) {
    console.log(`  ${version.digest.slice(0, 19)} ${version.created} ${version.tags.join(' ')}`);
    if (apply) await client.remove(name, version.id);
  }
}

async function main(argv) {
  const keepAt = argv.indexOf('--keep');
  const keep = keepAt < 0 ? 30 : Number(argv[keepAt + 1]);
  if (!Number.isInteger(keep) || keep < 1) throw new Error('--keep needs a whole number above 0');
  if (!process.env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is not set');
  const client = new GitHubPackages(process.env.GITHUB_TOKEN);
  for (const { name } of imageTargets(root))
    await cleanImage(client, name, { apply: argv.includes('--apply'), keep });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
