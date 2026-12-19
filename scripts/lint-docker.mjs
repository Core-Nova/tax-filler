// Dockerfile lint (CE08): hadolint on every tracked Dockerfile, on the Linux host; config in .hadolint.yaml.
// Usage: node scripts/lint-docker.mjs [--update]   (pnpm lint:docker; --update rewrites scripts/lint-baselines/docker.json)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { quoteAll, root, runLint, trackedFiles } from './lib/file-lint.mjs';

export const isDockerfile = (f) => /(^|\/)Dockerfile(\.[\w-]+)?$/.test(f) && !f.endsWith('.md');

/** hadolint -f gnu prints `hadolint:file:line: RULE message` (older versions: `file:line RULE message`); a parse error has a column and no rule. */
export const fileOf = (line) => /^(?:hadolint:)?(.+?):\d+(?::\d+)?:? /.exec(line)?.[1] ?? null;

export const spec = {
  name: 'docker',
  tool: 'hadolint',
  files: () => trackedFiles(isDockerfile),
  command: (files) => `hadolint --no-fail -f gnu --config .hadolint.yaml ${quoteAll(files)}`,
  fileOf,
};

/** The Gradle projects a build file names with project(":a:b"), as `a:b`. */
export const projectEdges = (buildFile) =>
  [...buildFile.matchAll(/project\(\s*":([\w:-]+)"\s*\)/g)].map((m) => m[1]);

/** True when `from` reaches `target` through the edges (a Map of project -> project[]). */
export function dependsOn(edges, from, target, seen = new Set()) {
  if (seen.has(from)) return false;
  seen.add(from);
  return (edges.get(from) ?? []).some((d) => d === target || dependsOn(edges, d, target, seen));
}

/** libs/flags packs flags/registry.yaml into its jar at build time (and fails without it), so the image build stage must COPY flags. */
export const copiesFlags = (dockerfile) => /^COPY\s+flags(\/registry\.yaml)?\s/m.test(dockerfile);

/** Gradle projects (libs, jurisdictions, services) with their build files, read from `dir`. */
export function gradleEdges(dir = root) {
  const edges = new Map();
  for (const group of ['libs', 'jurisdictions', 'services']) {
    if (!existsSync(join(dir, group))) continue;
    for (const name of readdirSync(join(dir, group))) {
      const file = join(dir, group, name, 'build.gradle.kts');
      if (existsSync(file)) edges.set(`${group}:${name}`, projectEdges(readFileSync(file, 'utf8')));
    }
  }
  return edges;
}

/** One message per service whose Gradle build reaches libs:flags while its Dockerfile does not copy flags/. */
export function flagsCopyProblems(dir = root) {
  const edges = gradleEdges(dir);
  const problems = [];
  for (const project of edges.keys()) {
    const dockerfile = join(dir, project.replace(':', '/'), 'Dockerfile');
    if (!project.startsWith('services:') || !existsSync(dockerfile)) continue;
    const text = readFileSync(dockerfile, 'utf8');
    if (text.includes('gradlew') && dependsOn(edges, project, 'libs:flags') && !copiesFlags(text))
      problems.push(
        `${project.replace(':', '/')}/Dockerfile: depends on libs/flags but does not COPY flags ./flags (the registry would be missing from the jar)`,
      );
  }
  return problems;
}

if (process.argv[1]?.endsWith('lint-docker.mjs')) {
  const problems = flagsCopyProblems();
  for (const p of problems) console.error(p);
  process.exit(problems.length > 0 ? 1 : runLint(spec, process.argv.slice(2)));
}
