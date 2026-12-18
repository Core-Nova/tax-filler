// OP12: reads the result files of scripts/vm-chaos-drill.sh and prints the rows of the results table of the runbook
// (docs/operations/runbook.md, "Chaos drills"). The files are key=value lines in packages/e2e/chaos-results/drills/
// (git-ignored). Usage: node scripts/chaos-report.mjs [folder]   (pnpm chaos:report)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DIR = join(root, 'packages/e2e/chaos-results/drills');

/** Recovery-time targets in seconds per drill (the runbook table repeats them). */
export const TARGETS = { pod: 90, db: 120, nats: 90 };

/** key=value lines to an object; blank lines and lines without "=" are ignored, the first "=" splits. */
export function parseResult(text) {
  const out = {};
  for (const line of text.replaceAll('\r', '').split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) out[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return out;
}

/** PASS or FAIL for a parsed result: recovery within the target and no failed check. Missing numbers fail. */
export function verdictOf(result) {
  const seconds = Number(result.recovery_seconds);
  const target = Number(result.target_seconds ?? TARGETS[result.drill]);
  if (!Number.isFinite(seconds) || !Number.isFinite(target) || seconds <= 0) return 'FAIL';
  if (seconds > target) return 'FAIL';
  return !result.failed_checks || result.failed_checks === 'none' ? 'PASS' : 'FAIL';
}

/** Short alert column: what the alert check found, or that it was skipped. */
export function alertColumn(result) {
  if (result.alert_check) return result.alert_check;
  if (!result.alert_expected) return 'n/a';
  const resolved = result.alert_resolved === 'yes' ? 'resolved' : 'NOT resolved';
  return `${result.alert_expected.split(' ')[0]}: ${result.alert_seen ?? 'none'}, ${resolved}`;
}

/** One markdown table row: date, drill, namespace, recovery, target, alert, verdict. */
export function tableRow(result) {
  const day = (result.started_utc ?? '').slice(0, 10) || 'unknown';
  const cells = [
    day,
    result.drill ?? '?',
    result.namespace ?? '?',
    `${result.recovery_seconds ?? '?'} s`,
    `${result.target_seconds ?? TARGETS[result.drill] ?? '?'} s`,
    alertColumn(result).replaceAll('|', '/'),
    verdictOf(result),
  ];
  return `| ${cells.join(' | ')} |`;
}

/** Table (header and rows) for the result files in `dir`, oldest first; a text when there are none. */
export function report(dir = DEFAULT_DIR) {
  if (!existsSync(dir)) return `no drill results yet (${dir} does not exist)`;
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.txt'))
    .sort();
  if (files.length === 0) return 'no drill results yet';
  const rows = files.map((name) => tableRow(parseResult(readFileSync(join(dir, name), 'utf8'))));
  const head = [
    '| Date (UTC) | Drill | Namespace | Recovery | Target | Alert | Result |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  return [...head, ...rows].join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(report(process.argv[2] ?? DEFAULT_DIR));
}
