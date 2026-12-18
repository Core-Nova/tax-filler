// Dockerfile lint (CE08): hadolint on every tracked Dockerfile, on the Linux host; config in .hadolint.yaml.
// Usage: node scripts/lint-docker.mjs [--update]   (pnpm lint:docker; --update rewrites scripts/lint-baselines/docker.json)
import { quoteAll, runLint, trackedFiles } from './lib/file-lint.mjs';

export const isDockerfile = (f) => /(^|\/)Dockerfile(\.[\w-]+)?$/.test(f) && !f.endsWith('.md');

/** hadolint -f gnu prints `file:line RULE message`. */
export const fileOf = (line) => /^(.+?):\d+ /.exec(line)?.[1] ?? null;

export const spec = {
  name: 'docker',
  tool: 'hadolint',
  files: () => trackedFiles(isDockerfile),
  command: (files) => `hadolint --no-fail -f gnu --config .hadolint.yaml ${quoteAll(files)}`,
  fileOf,
};

if (process.argv[1]?.endsWith('lint-docker.mjs'))
  process.exit(runLint(spec, process.argv.slice(2)));
