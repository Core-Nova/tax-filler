// Severity policy for the security scanners (P03). Pure functions: the reports of osv-scanner (dependencies),
// Trivy (container images) and gitleaks (secrets) are turned into one list of findings, the allowlist
// (config/security/scan-allowlist.yaml) is applied and the verdict is computed. scripts/scan.mjs runs the
// scanners and calls this; docs/security/scanning.md describes the policy.
//
//   fail      a HIGH or CRITICAL vulnerability that has a fixed version and is not on the allowlist,
//             and every secret finding that is not on the allowlist
//   report    everything else (below HIGH, no fix available yet, allowlisted)
import { parse } from 'yaml';

/** Severities that fail the build when a fix exists. */
export const FAILING_SEVERITIES = ['CRITICAL', 'HIGH'];
/** An accepted finding may be allowlisted for at most this many days from today. */
export const MAX_ALLOWLIST_DAYS = 180;
/** An entry of the reviewed Trivy ignore file (.trivyignore.yaml) may expire at most this many days from today. */
export const MAX_IGNORE_DAYS = 90;
/** Entries that expire within this many days are reported as a warning. */
export const WARN_DAYS = 14;
/** The scanners an allowlist entry can belong to. */
export const SCANNERS = ['deps', 'image', 'secrets'];

const DAY_MS = 86_400_000;

/** CVSS base score to the usual qualitative rating. */
export function severityFromScore(score) {
  const n = Number(score);
  if (!Number.isFinite(n) || n <= 0) return 'UNKNOWN';
  if (n >= 9) return 'CRITICAL';
  if (n >= 7) return 'HIGH';
  if (n >= 4) return 'MEDIUM';
  return 'LOW';
}

function normalizeSeverityName(name) {
  const upper = String(name ?? '').toUpperCase();
  if (upper === 'MODERATE') return 'MEDIUM';
  return ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(upper) ? upper : 'UNKNOWN';
}

/** Parses YYYY-MM-DD as a UTC date; null for anything else (including 2026-02-30). */
export function parseDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? ''));
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toISOString().slice(0, 10) === text ? date : null;
}

/**
 * Reads the allowlist file. Returns {entries, problems}: entries that are valid (expired ones are kept, marked
 * `expired`), problems for those that are not. Every entry needs an id, a reason and an expiry date at most
 * MAX_ALLOWLIST_DAYS ahead.
 */
export function parseAllowlist(text, today = new Date()) {
  const doc = parse(text) ?? {};
  const raw = Array.isArray(doc.entries) ? doc.entries : [];
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const entries = [];
  const problems = [];
  raw.forEach((item, index) => {
    const label = `entry ${index + 1} (${item?.id ?? 'no id'})`;
    const expires = parseDay(item?.expires);
    const scanners = [item?.scanner ?? []].flat().map(String);
    if (!item?.id) problems.push(`${label}: id is missing`);
    else if (!scanners.length || !scanners.every((s) => SCANNERS.includes(s)))
      problems.push(`${label}: scanner must be one or a list of ${SCANNERS.join(', ')}`);
    else if (item.id === '*' && !item.package) problems.push(`${label}: id '*' needs a package`);
    else if (!String(item.reason ?? '').trim()) problems.push(`${label}: reason is missing`);
    else if (!expires) problems.push(`${label}: expires must be a date like 2027-01-31`);
    else if ((expires.getTime() - start) / DAY_MS > MAX_ALLOWLIST_DAYS)
      problems.push(`${label}: expires more than ${MAX_ALLOWLIST_DAYS} days ahead`);
    else
      entries.push({
        id: String(item.id),
        scanners,
        package: item.package ? String(item.package) : undefined,
        path: item.path ? String(item.path) : undefined,
        reason: String(item.reason).trim(),
        expires: item.expires,
        expired: expires.getTime() < start,
        daysLeft: Math.round((expires.getTime() - start) / DAY_MS),
      });
  });
  return { entries, problems };
}

/** `pkg:maven/org.x/lib@1` is `org.x:lib`, `pkg:npm/%40s/n@1` is `@s/n`, `pkg:deb/debian/libc6@2?arch=a` is `libc6`. */
export function purlPackage(purl) {
  const m = /^pkg:([^/]+)\/(.+?)(?:@[^?#]*)?(?:[?#].*)?$/.exec(String(purl ?? ''));
  if (!m) return null;
  const parts = decodeURIComponent(m[2]).split('/');
  if (m[1] === 'maven') return parts.join(':');
  if (['deb', 'apk', 'rpm'].includes(m[1])) return parts.at(-1);
  return parts.join('/');
}

function ignoreDay(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '');
}

function ignoreProblem(item, expires, start) {
  if (!item?.id) return 'id is missing';
  if (!String(item.statement ?? '').trim()) return 'statement (why it is accepted) is missing';
  if (!expires) return 'expired_at must be a date like 2027-01-31';
  if ((expires.getTime() - start) / DAY_MS > MAX_IGNORE_DAYS)
    return `expired_at is more than ${MAX_IGNORE_DAYS} days ahead`;
  return null;
}

/** One ignore entry becomes one allowlist entry per path and per purl (or one without either). */
function ignoreToEntries(item, expires, start) {
  const base = {
    id: String(item.id),
    scanners: ['deps', 'image'],
    reason: String(item.statement).trim(),
    expires: ignoreDay(item.expired_at),
    expired: expires.getTime() < start,
    daysLeft: Math.round((expires.getTime() - start) / DAY_MS),
  };
  const paths = [item.paths ?? []].flat().map((path) => ({ path: `**${path}` }));
  const purls = [item.purls ?? []].flat().map((purl) => ({ package: purlPackage(purl) ?? purl }));
  const scopes = [...paths, ...purls];
  return (scopes.length ? scopes : [{}]).map((scope) => ({ ...base, ...scope }));
}

/**
 * Reads the reviewed Trivy ignore file (.trivyignore.yaml: `vulnerabilities:` with id, paths, purls, statement,
 * expired_at). Same result shape as parseAllowlist; every entry needs a statement and an expiry at most
 * MAX_IGNORE_DAYS ahead. Trivy itself skips expired entries, so they come back as findings.
 */
export function parseTrivyIgnore(text, today = new Date()) {
  const doc = parse(text) ?? {};
  const raw = Array.isArray(doc.vulnerabilities) ? doc.vulnerabilities : [];
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const entries = [];
  const problems = [];
  raw.forEach((item, index) => {
    const expires = parseDay(ignoreDay(item?.expired_at));
    const problem = ignoreProblem(item, expires, start);
    const label = `.trivyignore.yaml entry ${index + 1} (${item?.id ?? 'no id'})`;
    if (problem) problems.push(`${label}: ${problem}`);
    else entries.push(...ignoreToEntries(item, expires, start));
  });
  return { entries, problems };
}

function globToRegExp(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const parts = escaped.split('**').map((part) => part.replace(/\*/g, '[^/]*'));
  return new RegExp('^' + parts.join('.*') + '$');
}

/** Does the allowlist entry cover this finding? (id or an alias; scanner, package and path when the entry names them) */
export function entryMatches(entry, finding) {
  if (entry.scanners && !entry.scanners.includes(finding.scanner)) return false;
  if (entry.package && entry.package !== finding.package) return false;
  if (entry.path && !(finding.path && globToRegExp(entry.path).test(finding.path))) return false;
  if (entry.id === '*') return true; // every advisory of the named package (validated to have one)
  return [finding.id, ...(finding.aliases ?? [])].includes(entry.id);
}

function fixedInRange(range) {
  return (range.events ?? []).map((event) => event.fixed).filter(Boolean);
}

function fixedVersions(vulnerability, packageName) {
  const fixed = new Set();
  for (const affected of vulnerability.affected ?? []) {
    if (affected.package?.name && affected.package.name !== packageName) continue;
    for (const range of affected.ranges ?? []) fixedInRange(range).forEach((v) => fixed.add(v));
  }
  return [...fixed];
}

function osvSeverity(group, vulnerabilities) {
  const fromScore = severityFromScore(group.max_severity);
  if (fromScore !== 'UNKNOWN') return fromScore;
  for (const vulnerability of vulnerabilities) {
    const named = normalizeSeverityName(vulnerability.database_specific?.severity);
    if (named !== 'UNKNOWN') return named;
  }
  return 'UNKNOWN';
}

function osvFinding(entry, source, group, byId) {
  const vulnerabilities = group.ids.map((id) => byId.get(id)).filter(Boolean);
  const fixed = [...new Set(vulnerabilities.flatMap((v) => fixedVersions(v, entry.package.name)))];
  return {
    scanner: 'deps',
    id: group.ids[0],
    aliases: [...new Set([...group.ids, ...(group.aliases ?? [])])],
    package: entry.package.name,
    version: entry.package.version,
    ecosystem: entry.package.ecosystem,
    severity: osvSeverity(group, vulnerabilities),
    fixed: fixed.length ? fixed.join(', ') : null,
    path: source,
    summary: vulnerabilities[0]?.summary,
  };
}

/** Findings of an osv-scanner JSON report (`scan source --format json`). */
export function normalizeOsv(report) {
  const found = [];
  for (const result of report?.results ?? []) {
    const source = String(result.source?.path ?? '').replace(/^\/src\//, '');
    for (const entry of result.packages ?? []) {
      const byId = new Map((entry.vulnerabilities ?? []).map((v) => [v.id, v]));
      for (const group of entry.groups ?? []) found.push(osvFinding(entry, source, group, byId));
    }
  }
  return found;
}

/** Findings of a Trivy JSON report (`image --format json`); `image` names what was scanned. */
export function normalizeTrivy(report, image) {
  const found = [];
  for (const result of report?.Results ?? []) {
    for (const v of result.Vulnerabilities ?? []) {
      found.push({
        scanner: 'image',
        id: v.VulnerabilityID,
        aliases: [],
        package: v.PkgName,
        version: v.InstalledVersion,
        severity: normalizeSeverityName(v.Severity),
        fixed: v.FixedVersion ? String(v.FixedVersion) : null,
        path: `${image}: ${result.Target}`,
        summary: v.Title,
      });
    }
  }
  return found;
}

/** Findings of a gitleaks JSON report. The report is written with --redact: no secret value is ever read here. */
export function normalizeGitleaks(report) {
  return (Array.isArray(report) ? report : []).map((f) => ({
    scanner: 'secrets',
    id: f.RuleID,
    aliases: [],
    severity: 'SECRET',
    fixed: null,
    path: f.File,
    line: f.StartLine,
    commit: f.Commit ? String(f.Commit).slice(0, 12) : undefined,
    summary: f.Description,
  }));
}

/** The same vulnerability in several lock files (or layers) is one finding that lists every place. */
export function dedupe(findings) {
  const merged = new Map();
  for (const f of findings) {
    const key = [f.scanner, f.id, f.package, f.version, f.line, f.commit].join('|');
    const known = merged.get(key);
    if (!known) merged.set(key, { ...f, paths: [f.path] });
    else if (!known.paths.includes(f.path)) known.paths.push(f.path);
  }
  return [...merged.values()];
}

function isFailing(finding) {
  if (finding.scanner === 'secrets') return true;
  return FAILING_SEVERITIES.includes(finding.severity) && Boolean(finding.fixed);
}

/**
 * The verdict. `failing` fails the build; `allowed` are failing findings accepted by an unexpired entry;
 * `reported` are findings below the threshold or without a fix. `expiredUsed` lists expired entries that
 * would have covered a finding (they no longer do), `unused` entries that cover nothing.
 */
export function evaluate(findings, allowlist) {
  const result = { failing: [], allowed: [], reported: [], expiredUsed: [], unused: [] };
  const used = new Set();
  for (const finding of dedupe(findings)) {
    if (!isFailing(finding)) {
      result.reported.push(finding);
      continue;
    }
    const matching = allowlist.filter((entry) =>
      [finding, ...finding.paths.map((path) => ({ ...finding, path }))].some((f) =>
        entryMatches(entry, f),
      ),
    );
    const live = matching.find((entry) => !entry.expired);
    matching.forEach((entry) => used.add(entry));
    if (live) result.allowed.push({ ...finding, entry: live });
    else {
      result.failing.push(finding);
      if (matching.length) result.expiredUsed.push(...matching);
    }
  }
  result.unused = allowlist.filter((entry) => !used.has(entry));
  result.expiredUsed = [...new Set(result.expiredUsed)];
  return result;
}

/** Counts per severity, e.g. {CRITICAL: 0, HIGH: 3, MEDIUM: 12}. */
export function countBySeverity(findings) {
  const counts = {};
  for (const f of findings) counts[f.severity] = (counts[f.severity] ?? 0) + 1;
  return counts;
}

function line(f) {
  const where = f.scanner === 'secrets' ? `${f.path}:${f.line}` : `${f.package} ${f.version}`;
  const fix = f.scanner === 'secrets' ? '' : ` fixed in ${f.fixed ?? 'no fix yet'}`;
  return `  ${f.severity} ${f.id} ${where}${fix}`;
}

/** Text report for the terminal and the CI log (no secret values: findings carry file and line only). */
export function formatReport(scanner, findings, verdict, problems = []) {
  const out = [
    `${scanner}: ${dedupe(findings).length} findings ${JSON.stringify(countBySeverity(dedupe(findings)))}`,
  ];
  for (const p of problems) out.push(`  allowlist problem: ${p}`);
  if (verdict.failing.length) out.push(`FAIL ${verdict.failing.length} to fix or allowlist:`);
  for (const f of verdict.failing)
    out.push(
      line(f),
      `    in ${f.paths.slice(0, 3).join(', ')}${f.paths.length > 3 ? ', ...' : ''}`,
    );
  if (verdict.allowed.length) out.push(`allowlisted (${verdict.allowed.length}), by entry:`);
  const byEntry = new Map();
  for (const f of verdict.allowed) byEntry.set(f.entry, (byEntry.get(f.entry) ?? 0) + 1);
  for (const [entry, count] of byEntry) {
    const what = [entry.id, entry.package, entry.path].filter(Boolean).join(' ');
    out.push(
      `  ${count} x ${what}, until ${entry.expires}${entry.daysLeft <= WARN_DAYS ? ' (EXPIRES SOON)' : ''}`,
    );
  }
  for (const e of verdict.expiredUsed)
    out.push(`  EXPIRED allowlist entry ${e.id} (${e.expires}): fix it or renew it with a reason`);
  for (const e of verdict.unused) out.push(`  unused allowlist entry ${e.id}: remove it`);
  return out.join('\n');
}

/** True when the run must fail: failing findings or an allowlist file with invalid entries. */
export function shouldFail(verdict, problems = []) {
  return verdict.failing.length > 0 || problems.length > 0;
}
