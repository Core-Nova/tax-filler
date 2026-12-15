// Log audit (P04): fails when a service log holds personal or tax data.
//   node scripts/log-audit.mjs --dir .dev-logs                   one <service>.log per service (pnpm dev:stack -- --logs)
//   node scripts/log-audit.mjs --file stack.log                  one combined log, every line prefixed "[service] "
//   --markers <file>      synthetic values of one e2e run (written by packages/e2e/tests/log-audit.spec.ts); default
//                         <dir>/audit-markers.json when it exists
//   --allow-domain <d>    one more e-mail domain that may appear (repeatable); example.*, *.test, *.localhost always may
// Reports service, line number and kind of pattern (marker:<label>, egn, iban, email, card); never the matched text.
// Exit 1 when anything is found, 2 when there is nothing to scan.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_ALLOWED_DOMAINS, scanLines, splitCombined } from './lib/log-audit.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function option(args, name) {
  const out = [];
  args.forEach((a, i) => {
    if (a === name && args[i + 1]) out.push(args[i + 1]);
  });
  return out;
}

/** Loads markers `{ markers: [{label, value}] }`; labels stay, values never leave this process. */
export function loadMarkers(file) {
  if (!file || !existsSync(file)) return [];
  const parsed = JSON.parse(readFileSync(file, 'utf-8'));
  return (parsed.markers ?? []).filter((m) => m.label && m.value);
}

/** Findings for a folder of `<service>.log` files. */
export function auditDir(dir, markers, options) {
  const findings = [];
  const files = readdirSync(dir).filter((f) => f.endsWith('.log'));
  for (const f of files) {
    const text = readFileSync(path.join(dir, f), 'utf-8');
    findings.push(...scanLines(f.replace(/\.log$/, ''), text.split(/\r?\n/), markers, options));
  }
  return { findings, scanned: files.map((f) => f.replace(/\.log$/, '')) };
}

/** Findings for one combined log; line numbers are those of the combined file. */
export function auditCombined(file, markers, options) {
  const findings = [];
  const byService = splitCombined(readFileSync(file, 'utf-8'));
  for (const [service, rows] of byService) {
    for (const row of rows) {
      const hits = scanLines(service, [row.text], markers, options);
      for (const h of hits) findings.push({ ...h, line: row.line });
    }
  }
  return { findings, scanned: [...byService.keys()] };
}

export function report({ findings, scanned }) {
  const lines = [`log audit: scanned ${scanned.length} log(s): ${scanned.join(', ')}`];
  const counts = new Map();
  for (const f of findings) {
    lines.push(`  ${f.service}:${f.line}  ${f.kind}`);
    const key = `${f.service} ${f.kind}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  lines.push(
    findings.length === 0 ? 'log audit: clean' : `log audit: ${findings.length} finding(s)`,
  );
  for (const [key, n] of counts) lines.push(`  ${key}: ${n}`);
  return lines.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const dir = option(args, '--dir')[0];
  const file = option(args, '--file')[0];
  if (!dir && !file) {
    console.error(
      'usage: node scripts/log-audit.mjs (--dir <folder> | --file <combined log>) [--markers <file>] [--allow-domain <d>]',
    );
    process.exit(2);
  }
  const markerFile =
    option(args, '--markers')[0] ?? (dir ? path.join(dir, 'audit-markers.json') : undefined);
  const markers = loadMarkers(markerFile);
  const options = { allowedDomains: undefined };
  const extra = option(args, '--allow-domain');
  if (extra.length) {
    options.allowedDomains = [...DEFAULT_ALLOWED_DOMAINS, ...extra];
  }
  const target = dir ?? file;
  if (!existsSync(target)) {
    console.error(`log audit: ${target} does not exist`);
    process.exit(2);
  }
  const result = dir ? auditDir(dir, markers, options) : auditCombined(file, markers, options);
  if (result.scanned.length === 0) {
    console.error('log audit: no logs to scan');
    process.exit(2);
  }
  console.log(`log audit: ${markers.length} marker(s) loaded`);
  console.log(report(result));
  process.exit(result.findings.length === 0 ? 0 : 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
