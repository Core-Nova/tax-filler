// What the security scanners look at (P03), read from the repository, never from a hand-kept list:
//   images     one per Dockerfile in apps/* and services/*, plus one per `worker-<cc>` stage of a Dockerfile
//              (the name is the one scripts/docker-build-all.sh gives: services/<x> -> <x>, apps/admin -> admin-web)
//   lock files pnpm-lock.yaml, uv.lock of every Python project, gradle.lockfile of every Gradle project (written
//              for the scan by scripts/gradle/dependency-lock.init.gradle)
// ci-affected.mjs uses imageTargets() to pick the images a change can affect.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const IMAGE_ROOTS = ['apps', 'services'];
/** Folder name to image name, where the two differ. */
const APP_IMAGE_NAMES = { admin: 'admin-web' };

function listDirs(root, rel) {
  const dir = join(root, rel);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${rel}/${entry.name}`)
    .sort();
}

/** Names of the `FROM ... AS worker-<cc>` stages of a Dockerfile: each is the scanner worker of a country (CY14). */
export function workerStages(dockerfileText) {
  const stages = [];
  for (const m of dockerfileText.matchAll(/^FROM\s+\S+\s+AS\s+(worker-[a-z]{2})\s*$/gim)) {
    stages.push(m[1].toLowerCase());
  }
  return stages;
}

/**
 * Container images of the repository: [{name, dir, dockerfile, target}], `dir` being the folder that owns the
 * image (the project a change in it affects), `target` the build stage or undefined for the last stage.
 */
export function imageTargets(root) {
  const images = [];
  for (const base of IMAGE_ROOTS) {
    for (const dir of listDirs(root, base)) {
      const dockerfile = `${dir}/Dockerfile`;
      if (!existsSync(join(root, dockerfile))) continue;
      const folder = dir.split('/').pop();
      const name = base === 'apps' ? (APP_IMAGE_NAMES[folder] ?? folder) : folder;
      images.push({ name, dir, dockerfile, target: undefined });
      for (const stage of workerStages(readFileSync(join(root, dockerfile), 'utf8'))) {
        images.push({
          name: `${folder.replace(/-service$/, '')}-${stage}`,
          dir,
          dockerfile,
          target: stage,
        });
      }
    }
  }
  return images;
}

/** The image of a name given on the command line, or an error that lists the known names. */
export function findImage(root, name) {
  const images = imageTargets(root);
  const found = images.find((image) => image.name === name);
  if (!found)
    throw new Error(`unknown image ${name}; known: ${images.map((i) => i.name).join(' ')}`);
  return found;
}

/**
 * Dependency lock files to scan, relative to the repository root. `model` is the one of ci-affected.mjs
 * (loadModel): Gradle projects with a gradle.lockfile (the init script writes them; `withGradle` false leaves
 * them out), Python projects their uv.lock, the workspace its pnpm-lock.yaml. Files that do not exist are left out.
 */
export function lockfileTargets(root, model, { withGradle = true } = {}) {
  const files = [];
  if (existsSync(join(root, 'pnpm-lock.yaml'))) files.push('pnpm-lock.yaml');
  for (const project of model.python) {
    if (existsSync(join(root, project.dir, 'uv.lock'))) files.push(`${project.dir}/uv.lock`);
  }
  if (withGradle) {
    if (existsSync(join(root, 'buildSrc'))) files.push('buildSrc/gradle.lockfile');
    for (const project of model.kotlin) files.push(`${project.dir}/gradle.lockfile`);
  }
  return files.filter((file) => existsSync(join(root, file)));
}
