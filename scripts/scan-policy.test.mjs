import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MAX_ALLOWLIST_DAYS,
  MAX_IGNORE_DAYS,
  evaluate,
  formatReport,
  normalizeGitleaks,
  normalizeOsv,
  normalizeTrivy,
  parseAllowlist,
  parseTrivyIgnore,
  purlPackage,
  entryMatches,
  severityFromScore,
  shouldFail,
} from './scan-policy.mjs';

const TODAY = new Date(Date.UTC(2026, 11, 17));

const osvReport = {
  results: [
    {
      source: { path: '/src/services/a/gradle.lockfile' },
      packages: [
        {
          package: { name: 'org.x:lib', version: '1.0', ecosystem: 'Maven' },
          groups: [
            { ids: ['GHSA-high'], aliases: ['CVE-1'], max_severity: '7.5' },
            { ids: ['GHSA-nofix'], aliases: [], max_severity: '9.8' },
            { ids: ['GHSA-medium'], aliases: [], max_severity: '5.3' },
            { ids: ['GHSA-named'], aliases: [], max_severity: '' },
          ],
          vulnerabilities: [
            {
              id: 'GHSA-high',
              summary: 'bad',
              affected: [
                {
                  package: { name: 'org.x:lib' },
                  ranges: [{ events: [{ introduced: '0' }, { fixed: '1.1' }] }],
                },
              ],
            },
            { id: 'GHSA-nofix', affected: [{ ranges: [{ events: [{ introduced: '0' }] }] }] },
            { id: 'GHSA-medium', affected: [{ ranges: [{ events: [{ fixed: '2.0' }] }] }] },
            {
              id: 'GHSA-named',
              database_specific: { severity: 'CRITICAL' },
              affected: [{ ranges: [{ events: [{ fixed: '3.0' }] }] }],
            },
          ],
        },
      ],
    },
    {
      source: { path: '/src/services/b/gradle.lockfile' },
      packages: [
        {
          package: { name: 'org.x:lib', version: '1.0', ecosystem: 'Maven' },
          groups: [{ ids: ['GHSA-high'], aliases: ['CVE-1'], max_severity: '7.5' }],
          vulnerabilities: [
            { id: 'GHSA-high', affected: [{ ranges: [{ events: [{ fixed: '1.1' }] }] }] },
          ],
        },
      ],
    },
  ],
};

const entry = (over) => ({
  id: 'GHSA-high',
  scanners: ['deps'],
  reason: 'r',
  expires: '2027-01-31',
  expired: false,
  ...over,
});

test('CVSS scores map to the usual ratings', () => {
  assert.deepEqual([9.8, 9, 8.9, 7, 6.9, 4, 3.9, 0, 'x'].map(severityFromScore), [
    'CRITICAL',
    'CRITICAL',
    'HIGH',
    'HIGH',
    'MEDIUM',
    'MEDIUM',
    'LOW',
    'UNKNOWN',
    'UNKNOWN',
  ]);
});

test('osv findings carry severity, fixed version and the lock file; the advisory name is the fallback severity', () => {
  const found = normalizeOsv(osvReport);
  const byId = Object.fromEntries(
    found.filter((f) => f.path.includes('/a/')).map((f) => [f.id, f]),
  );
  assert.equal(byId['GHSA-high'].severity, 'HIGH');
  assert.equal(byId['GHSA-high'].fixed, '1.1');
  assert.equal(byId['GHSA-high'].path, 'services/a/gradle.lockfile');
  assert.equal(byId['GHSA-nofix'].fixed, null);
  assert.equal(byId['GHSA-named'].severity, 'CRITICAL');
});

test('the policy fails on HIGH or CRITICAL with a fix and only on those', () => {
  const verdict = evaluate(normalizeOsv(osvReport), []);
  assert.deepEqual(verdict.failing.map((f) => f.id).sort(), ['GHSA-high', 'GHSA-named']);
  assert.deepEqual(verdict.reported.map((f) => f.id).sort(), ['GHSA-medium', 'GHSA-nofix']);
  // the same advisory in two lock files is one finding with two places
  assert.deepEqual(verdict.failing.find((f) => f.id === 'GHSA-high').paths.length, 2);
});

test('an unexpired allowlist entry accepts a finding by id, alias or package wildcard', () => {
  for (const e of [entry({}), entry({ id: 'CVE-1' })]) {
    const verdict = evaluate(normalizeOsv(osvReport), [e]);
    assert.deepEqual(
      verdict.allowed.map((f) => f.id),
      ['GHSA-high'],
    );
    assert.equal(verdict.failing.length, 1, JSON.stringify(e));
  }
  const all = evaluate(normalizeOsv(osvReport), [entry({ id: '*', package: 'org.x:lib' })]);
  assert.equal(all.failing.length, 0);
  assert.equal(all.allowed.length, 2);
});

test('an entry for another package, scanner or path does not match', () => {
  const found = normalizeOsv(osvReport);
  for (const e of [
    entry({ package: 'other:lib' }),
    entry({ scanners: ['image', 'secrets'] }),
    entry({ path: 'services/zzz/**' }),
  ])
    assert.equal(evaluate(found, [e]).allowed.length, 0, JSON.stringify(e));
  assert.equal(evaluate(found, [entry({ path: 'services/*/gradle.lockfile' })]).allowed.length, 1);
});

test('an expired entry no longer accepts the finding and is reported', () => {
  const verdict = evaluate(normalizeOsv(osvReport), [entry({ expired: true })]);
  assert.equal(verdict.allowed.length, 0);
  assert.equal(verdict.failing.length, 2);
  assert.equal(verdict.expiredUsed.length, 1);
  assert.match(formatReport('deps', [], verdict), /EXPIRED allowlist entry GHSA-high/);
});

test('an entry that covers nothing is reported as unused', () => {
  const verdict = evaluate([], [entry({ id: 'GHSA-gone' })]);
  assert.equal(verdict.unused.length, 1);
  assert.equal(shouldFail(verdict), false);
});

const day = (n) => new Date(TODAY.getTime() + n * 86_400_000).toISOString().slice(0, 10);

test('allowlist: id, scanner, reason and a date within the limit are required; expiry is judged against today', () => {
  const text = `
entries:
  - { id: A, scanner: deps, reason: ok, expires: ${day(10)} }
  - { id: B, scanner: deps, reason: old, expires: ${day(-1)} }
  - { id: C, scanner: deps, reason: ' ', expires: ${day(10)} }
  - { id: D, scanner: deps, reason: far, expires: ${day(MAX_ALLOWLIST_DAYS + 1)} }
  - { id: E, scanner: deps, reason: bad date, expires: 2026-02-30 }
  - { reason: no id, scanner: deps, expires: ${day(5)} }
  - { id: F, reason: no scanner, expires: ${day(5)} }
  - { id: H, scanner: [deps, nonsense], reason: bad scanner, expires: ${day(5)} }
  - { id: I, scanner: [deps, image], reason: two scanners, expires: ${day(5)} }
  - { id: '*', scanner: deps, reason: wildcard without package, expires: ${day(5)} }
  - { id: G, scanner: deps, reason: edge, expires: ${day(MAX_ALLOWLIST_DAYS)} }
`;
  const { entries, problems } = parseAllowlist(text, TODAY);
  assert.deepEqual(
    entries.map((e) => [e.id, e.expired]),
    [
      ['A', false],
      ['B', true],
      ['I', false],
      ['G', false],
    ],
  );
  assert.equal(problems.length, 7);
  assert.deepEqual(entries[2].scanners, ['deps', 'image']);
  assert.deepEqual(entries[2].scanners, ['deps', 'image']);
  assert.equal(entries[0].daysLeft, 10);
  assert.equal(shouldFail({ failing: [] }, problems), true);
  assert.deepEqual(parseAllowlist('', TODAY), { entries: [], problems: [] });
});

test('trivy findings: unfixed ones are reported, fixed HIGH ones fail', () => {
  const report = {
    Results: [
      {
        Target: 'debian 12',
        Vulnerabilities: [
          {
            VulnerabilityID: 'CVE-2',
            PkgName: 'libc',
            InstalledVersion: '1',
            FixedVersion: '2',
            Severity: 'HIGH',
          },
          {
            VulnerabilityID: 'CVE-3',
            PkgName: 'libc',
            InstalledVersion: '1',
            Severity: 'CRITICAL',
          },
          {
            VulnerabilityID: 'CVE-4',
            PkgName: 'zlib',
            InstalledVersion: '1',
            FixedVersion: '2',
            Severity: 'LOW',
          },
        ],
      },
    ],
  };
  const verdict = evaluate(normalizeTrivy(report, 'bff'), []);
  assert.deepEqual(
    verdict.failing.map((f) => f.id),
    ['CVE-2'],
  );
  assert.equal(verdict.reported.length, 2);
  assert.equal(verdict.failing[0].path, 'bff: debian 12');
});

test('every secret finding fails unless allowlisted by rule and path; the report holds no secret value', () => {
  const report = [
    {
      RuleID: 'aws-access-token',
      File: 'a/b.txt',
      StartLine: 3,
      Commit: 'abcdef0123456789',
      Secret: 'REDACTED',
      Match: 'x',
    },
  ];
  const found = normalizeGitleaks(report);
  assert.equal(evaluate(found, []).failing.length, 1);
  const allowed = evaluate(found, [
    { ...entry({ id: 'aws-access-token', scanners: ['secrets'], path: 'a/*.txt' }) },
  ]);
  assert.equal(allowed.failing.length, 0);
  const text = formatReport('secrets', found, evaluate(found, []));
  assert.match(text, /a\/b\.txt:3/);
  assert.ok(!/REDACTED|Secret/.test(text));
  assert.deepEqual(normalizeGitleaks(null), []);
});

test('S05: .trivyignore.yaml entries need an id, a statement and an expiry at most 90 days ahead', () => {
  const text = `
vulnerabilities:
  - { id: CVE-1, statement: no fix yet, expired_at: ${day(10)} }
  - { id: CVE-2, statement: ' ', expired_at: ${day(10)} }
  - { id: CVE-3, statement: far, expired_at: ${day(MAX_IGNORE_DAYS + 1)} }
  - { id: CVE-4, statement: no date }
  - { statement: no id, expired_at: ${day(5)} }
  - { id: CVE-5, statement: edge, expired_at: ${day(MAX_IGNORE_DAYS)}, paths: [usr/bin/pebble, app/x], purls: ['pkg:deb/debian/libc6@2.36?arch=amd64'] }
`;
  const { entries, problems } = parseTrivyIgnore(text, TODAY);
  assert.equal(problems.length, 4);
  assert.deepEqual(
    entries.map((e) => [e.id, e.package, e.path]),
    [
      ['CVE-1', undefined, undefined],
      ['CVE-5', undefined, '**usr/bin/pebble'],
      ['CVE-5', undefined, '**app/x'],
      ['CVE-5', 'libc6', undefined],
    ],
  );
  assert.equal(entries[0].reason, 'no fix yet');
  assert.deepEqual(parseTrivyIgnore('', TODAY), { entries: [], problems: [] });
});

const imageFinding = (path) => ({ scanner: 'image', id: 'CVE-9', package: 'stdlib', path });

test('S05: an ignore entry with a path covers a finding in that file only; expired entries do not cover', () => {
  const { entries } = parseTrivyIgnore(
    `vulnerabilities:\n  - { id: CVE-9, paths: [usr/bin/pebble], statement: s, expired_at: ${day(30)} }\n`,
    TODAY,
  );
  assert.equal(entryMatches(entries[0], imageFinding('svc: usr/bin/pebble')), true);
  assert.equal(entryMatches(entries[0], imageFinding('svc: usr/bin/other')), false);
  const expired = parseTrivyIgnore(
    `vulnerabilities:\n  - { id: CVE-9, statement: s, expired_at: ${day(-2)} }\n`,
    TODAY,
  );
  assert.equal(expired.entries[0].expired, true);
});

test('S05: package urls become package names', () => {
  assert.equal(purlPackage('pkg:maven/org.x/lib@1.0'), 'org.x:lib');
  assert.equal(purlPackage('pkg:npm/%40scope/name@2'), '@scope/name');
  assert.equal(purlPackage('pkg:apk/alpine/musl@1.2?arch=x86_64'), 'musl');
  assert.equal(purlPackage('nonsense'), null);
});

test('S05: the real .trivyignore.yaml is valid today: statement and an expiry at most 90 days out per entry', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const text = readFileSync(join(root, '.trivyignore.yaml'), 'utf8');
  assert.deepEqual(parseTrivyIgnore(text).problems, []);
});
