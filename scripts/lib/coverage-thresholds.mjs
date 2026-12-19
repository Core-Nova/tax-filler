// TP03: the coverage minimum of a folder comes from its type. The table is the `coverage:` section of
// docs/engineering/service-types.yaml and the type of a folder is its `folders:` line there, so a threshold is changed in
// one place. Used by the Vitest configs (`coverageFor`); the Python service reads the same table through
// `services/document-service/pyproject.toml` (fail_under, kept equal by scripts/coverage-thresholds.test.mjs).
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES_FILE = join(ROOT, 'docs', 'engineering', 'service-types.yaml');

/** The minimum per metric for the type of `folder` (repository-relative, e.g. `apps/bff`). */
export function thresholdsFor(folder, text = readFileSync(TYPES_FILE, 'utf8')) {
  const table = parse(text);
  const type = table.folders?.[folder];
  if (!type) throw new Error(`${folder} has no type in docs/engineering/service-types.yaml`);
  const minimum = table.coverage?.[type];
  if (!minimum) throw new Error(`type "${type}" has no coverage minimum in service-types.yaml`);
  return { type, ...minimum };
}

/**
 * The Vitest `test.coverage` block for the package whose config lives in `packageDir` (absolute). Reports go to
 * `coverage/`: text summary in the log, `coverage-summary.json` for the CI job summary, lcov for tools.
 */
export function coverageFor(packageDir) {
  const folder = relative(ROOT, packageDir).split('\\').join('/');
  const { lines, statements, functions, branches } = thresholdsFor(folder);
  return {
    provider: 'v8',
    include: ['src/**'],
    reporter: ['text-summary', 'json-summary', 'lcov'],
    reportsDirectory: 'coverage',
    thresholds: { lines, statements, functions, branches },
  };
}
