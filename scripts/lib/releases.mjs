// Release files deploy/k8s/releases/<env>.json: which image build an environment runs (deploy/k8s/releases/README.md).
// The overlay generator pins the images by digest from them; scripts/ci-images.mjs writes them (S15, S17, S18).
import { existsSync, readFileSync } from 'node:fs';

/** Where GitHub Actions pushes the images (S06). GHCR names are lower case. */
export const GHCR = 'ghcr.io/core-nova/tax-filler';
/** The registry the base manifests name. */
export const LOCAL_REGISTRY = 'localhost:5000/taxfiller';
/** The pull Secret of each environment (scripts/vm-k8s-ghcr-pull-secret.sh, S14). */
export const PULL_SECRET = 'ghcr-pull';

export const DIGEST = /^sha256:[0-9a-f]{64}$/;
export const SHA_TAG = /^sha-[0-9a-f]{12}$/;
export const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** Problems of a parsed release file (empty when valid). `services` are the image names that may appear. */
export function releaseProblems(release, services) {
  if (!release || typeof release !== 'object' || Array.isArray(release)) return ['not an object'];
  const problems = [];
  if (![GHCR, LOCAL_REGISTRY].includes(release.registry))
    problems.push(`registry must be ${GHCR} or ${LOCAL_REGISTRY}`);
  if (release.version !== undefined && !VERSION.test(release.version))
    problems.push(`version must look like 1.4.0, got ${release.version}`);
  const images = release.images;
  if (!images || typeof images !== 'object' || Array.isArray(images))
    return [...problems, 'images must map a service to {tag, digest}'];
  for (const [name, image] of Object.entries(images)) {
    if (!services.includes(name)) problems.push(`unknown service "${name}"`);
    if (!DIGEST.test(image?.digest ?? ''))
      problems.push(`${name} needs a digest of the form sha256:<64 hex characters>`);
    if (!SHA_TAG.test(image?.tag ?? ''))
      problems.push(`${name} needs a tag of the form sha-<12 hex characters>`);
  }
  return problems;
}

/** A release file, or null when it does not exist; throws on a file that is not valid. */
export function readRelease(file, services) {
  if (!existsSync(file)) return null;
  const release = JSON.parse(readFileSync(file, 'utf8'));
  const problems = releaseProblems(release, services);
  if (problems.length) throw new Error(`${file}: ${problems.join('; ')}`);
  return release;
}

/** The text of a release file: images sorted by name, so a change shows as one line per image. */
export function releaseText({ registry, version, images }) {
  const sorted = Object.fromEntries(
    Object.entries(images)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, { tag, digest }]) => [name, { tag, digest }]),
  );
  return `${JSON.stringify({ registry, ...(version ? { version } : {}), images: sorted }, null, 2)}\n`;
}
