// TP03: prints a Markdown coverage table for the CI job summary.
//   node scripts/coverage-summary.mjs <name> <report.json>
// The report is Vitest's `coverage-summary.json` (json-summary reporter) or coverage.py's `coverage.json`. A missing report
// prints a note and exits 0 (the test step is what fails the job).
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Percent figures `{ lines, statements, functions, branches }` from either report shape, or null. */
export function summarise(report) {
  if (report.total?.lines && report.total?.statements) {
    const t = report.total;
    return {
      lines: t.lines.pct,
      statements: t.statements.pct,
      functions: t.functions.pct,
      branches: t.branches.pct,
    };
  }
  const t = report.totals;
  if (t && typeof t.percent_covered === 'number') {
    const branches = t.num_branches ? (100 * t.covered_branches) / t.num_branches : null;
    return { lines: t.percent_covered, statements: t.percent_statements_covered ?? null, branches };
  }
  return null;
}

const cell = (v) => (typeof v === 'number' ? `${Math.round(v * 100) / 100}%` : 'n/a');

export function markdown(name, figures) {
  const head = `### Coverage: ${name}\n\n| lines | statements | functions | branches |\n| --- | --- | --- | --- |\n`;
  if (!figures) return `${head}| no figures in the report | | | |\n`;
  const row = ['lines', 'statements', 'functions', 'branches'].map((k) => cell(figures[k]));
  return `${head}| ${row.join(' | ')} |\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name, file] = process.argv.slice(2);
  if (!name || !file) {
    console.error('usage: node scripts/coverage-summary.mjs <name> <report.json>');
    process.exit(2);
  }
  if (!existsSync(file)) console.log(`### Coverage: ${name}\n\nNo report at ${file}.\n`);
  else console.log(markdown(name, summarise(JSON.parse(readFileSync(file, 'utf8')))));
}
