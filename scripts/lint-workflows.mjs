// GitHub Actions workflow lint (CE08): actionlint on .github/workflows, on the Linux host.
// Usage: node scripts/lint-workflows.mjs [--update]   (pnpm lint:workflows)
import { quoteAll, runLint, trackedFiles } from './lib/file-lint.mjs';

export const isWorkflow = (f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f);

/** actionlint -oneline prints `file:line:col: message [kind]`. */
export const fileOf = (line) => /^(.+?):\d+:\d+: /.exec(line)?.[1] ?? null;

export const spec = {
  name: 'workflows',
  tool: 'actionlint',
  files: () => trackedFiles(isWorkflow),
  command: (files) => `actionlint -oneline ${quoteAll(files)}`,
  fileOf,
};

if (process.argv[1]?.endsWith('lint-workflows.mjs'))
  process.exit(runLint(spec, process.argv.slice(2)));
