// Pure helpers of the backup and restore rehearsal (scripts/backup.mjs): parsing psql output, comparing the
// source with the restored copy, choosing the object sample and formatting the report. No I/O.
import { createHash } from 'node:crypto';

/** Container names the rehearsal may create; anything else is never removed by `cleanup`. */
export const THROWAWAY_PREFIX = 'tf-rehearsal';
/** The only k3s namespace the scripts may read (local-vm overlay). Prod and staging are refused. */
export const K8S_ALLOWED_NAMESPACE = 'taxfiller-data';

/** `name|count` lines (one table per line) -> {name: count}. */
export function parseCounts(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^(.+)\|(\d+)$/.exec(line.trim());
    if (m) out[m[1]] = Number(m[2]);
  }
  return out;
}

/** Flyway history rows `rank:version:checksum:success`, in order; blank lines dropped. */
export function parseFlyway(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * Compares table counts. `before`/`after` are the source counts taken before and after the dump; when they differ the
 * source was written to during the dump and a restored count anywhere between them is accepted (warning).
 * Returns {ok, warn, tables, rows, mismatches:[{table, expected, actual}]}.
 */
export function compareCounts(before, after, restored) {
  const names = [
    ...new Set([...Object.keys(before), ...Object.keys(after), ...Object.keys(restored)]),
  ].sort();
  const mismatches = [];
  let drift = false;
  let rows = 0;
  for (const t of names) {
    const lo = Math.min(before[t] ?? NaN, after[t] ?? NaN);
    const hi = Math.max(before[t] ?? NaN, after[t] ?? NaN);
    const actual = restored[t];
    rows += actual ?? 0;
    const stable = before[t] === after[t];
    if (!stable && actual >= lo && actual <= hi) {
      drift = true;
    } else if (actual === undefined || actual !== before[t] || !stable) {
      mismatches.push({ table: t, expected: stable ? before[t] : `${lo}..${hi}`, actual });
    }
  }
  return { ok: mismatches.length === 0, warn: drift, tables: names.length, rows, mismatches };
}

/** True when two Flyway histories are identical (same order, versions, checksums, success flags). */
export const flywayMatches = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Flyway histories per schema ({schema: rows[]}) are identical, with the same schemas on both sides. */
export function flywayAllMatch(a, b) {
  const sa = Object.keys(a).sort();
  const sb = Object.keys(b).sort();
  return sa.length === sb.length && sa.every((k, i) => k === sb[i] && flywayMatches(a[k], b[k]));
}

/** Deterministic sample of `n` items: the same stamp always picks the same ones. */
export function pickSample(items, n, seed) {
  const ranked = items
    .map((item) => ({ item, h: createHash('sha256').update(`${seed}:${item}`).digest('hex') }))
    .sort((x, y) => (x.h < y.h ? -1 : 1));
  return ranked.slice(0, n).map((r) => r.item);
}

/** `20261217T101500Z` for a Date. */
export const stampOf = (d = new Date()) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
export const STAMP_RE = /^\d{8}T\d{6}Z$/;

/** Backup folder names to delete so that only the newest `keep` remain (names that are not stamps are never listed). */
export function pruneList(names, keep) {
  const stamps = names.filter((n) => STAMP_RE.test(n)).sort();
  return stamps.slice(0, Math.max(0, stamps.length - keep));
}

/** Refuses anything but the local-vm data namespace: prod, staging and every other namespace stay untouched. */
export function assertAllowedNamespace(ns) {
  if (ns !== K8S_ALLOWED_NAMESPACE) {
    throw new Error(
      `namespace ${ns} refused: only ${K8S_ALLOWED_NAMESPACE} (local-vm overlay) may be backed up here`,
    );
  }
}

/** Seconds with one decimal. */
export const secs = (ms) => `${(ms / 1000).toFixed(1)}s`;
const mib = (b) => `${(b / 1048576).toFixed(1)} MiB`;

/** The short rehearsal report (counts and timings only). `r` is built by scripts/backup.mjs. */
export function formatReport(r) {
  const lines = [];
  lines.push(`Backup and restore rehearsal ${r.stamp} (source: ${r.source})`);
  lines.push('');
  lines.push('database       tables      rows  dump       flyway  counts');
  for (const d of r.databases) {
    const flyway = d.flyway === null ? 'n/a' : d.flyway ? 'match' : 'DIFF';
    const counts = d.counts.ok
      ? d.counts.warn
        ? 'ok (source changed during dump)'
        : 'match'
      : `MISMATCH ${d.counts.mismatches.length}`;
    lines.push(
      `${d.name.padEnd(14)} ${String(d.counts.tables).padStart(6)} ${String(d.counts.rows).padStart(9)}  ${mib(d.dumpBytes).padEnd(9)}  ${flyway.padEnd(6)}  ${counts}`,
    );
  }
  lines.push('');
  const s = r.s3;
  lines.push(
    `object store: ${s.buckets} buckets, ${s.objects} objects, ${mib(s.bytes)}; listing ${s.listingOk ? 'match' : 'DIFF'}; sample ${s.sampleOk}/${s.sampleSize} checksums match`,
  );
  lines.push('');
  const t = r.timings;
  lines.push(
    `backup   ${secs(t.backup)}  (postgres ${secs(t.backupPg)}, objects ${secs(t.backupS3)})`,
  );
  lines.push(
    `restore  ${secs(t.restore)}  (target start ${secs(t.targetStart)}, postgres ${secs(t.restorePg)}, objects ${secs(t.restoreS3)})`,
  );
  lines.push(`verify   ${secs(t.verify)}`);
  lines.push(
    `RTO measured ${secs(t.restore + t.verify)} (empty target to verified); RPO of this run: backup snapshot was ${secs(t.restore + t.verify)} old when verified, plus the interval between backups (RPO = interval + backup time)`,
  );
  lines.push(`result: ${r.pass ? (r.warnings ? 'PASS with warnings' : 'PASS') : 'FAIL'}`);
  return lines.join('\n');
}
