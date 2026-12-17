import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertAllowedNamespace,
  compareCounts,
  flywayAllMatch,
  flywayMatches,
  formatReport,
  parseCounts,
  parseFlyway,
  pickSample,
  pruneList,
  stampOf,
} from './lib/backup-lib.mjs';
import { parseBuckets, parseObjects, signRequest } from './lib/s3-lite.mjs';

test('parseCounts reads name|count lines and ignores noise', () => {
  assert.deepEqual(parseCounts('public.a|3\r\npublic.b|0\n\nWARNING x\npublic.c d|7\n'), {
    'public.a': 3,
    'public.b': 0,
    'public.c d': 7,
  });
});

test('parseFlyway keeps order and drops blanks', () => {
  assert.deepEqual(parseFlyway('1:1:123:t\n\n2:2:-9:t\n'), ['1:1:123:t', '2:2:-9:t']);
  assert.ok(flywayMatches(['a', 'b'], ['a', 'b']));
  assert.ok(!flywayMatches(['a', 'b'], ['a']));
  assert.ok(!flywayMatches(['a', 'b'], ['b', 'a']));
});

test('flywayAllMatch compares every schema', () => {
  assert.ok(flywayAllMatch({ public: ['1'], t_x: ['1', '2'] }, { t_x: ['1', '2'], public: ['1'] }));
  assert.ok(!flywayAllMatch({ public: ['1'] }, { public: ['1'], t_x: ['1'] }));
  assert.ok(!flywayAllMatch({ public: ['1', '2'] }, { public: ['1'] }));
});

test('compareCounts: equal counts pass, differences and missing tables fail', () => {
  const same = { t1: 5, t2: 0 };
  assert.deepEqual(compareCounts(same, same, same), {
    ok: true,
    warn: false,
    tables: 2,
    rows: 5,
    mismatches: [],
  });
  const bad = compareCounts(same, same, { t1: 4, t2: 0 });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.mismatches, [{ table: 't1', expected: 5, actual: 4 }]);
  assert.equal(compareCounts(same, same, { t1: 5 }).ok, false);
  assert.equal(compareCounts(same, same, { ...same, extra: 1 }).ok, false);
});

test('compareCounts: a source that changed during the dump accepts counts in between, with a warning', () => {
  const r = compareCounts({ t: 10 }, { t: 12 }, { t: 11 });
  assert.equal(r.ok, true);
  assert.equal(r.warn, true);
  assert.equal(compareCounts({ t: 10 }, { t: 12 }, { t: 13 }).ok, false);
  assert.equal(compareCounts({ t: 10 }, { t: 12 }, { t: 9 }).ok, false);
});

test('pickSample is deterministic, bounded and varies with the seed', () => {
  const items = Array.from({ length: 50 }, (_, i) => `b/k${i}`);
  const a = pickSample(items, 5, 's1');
  assert.deepEqual(a, pickSample(items, 5, 's1'));
  assert.equal(a.length, 5);
  assert.notDeepEqual(a, pickSample(items, 5, 's2'));
  assert.equal(pickSample(['x'], 5, 's').length, 1);
});

test('pruneList keeps the newest and never lists other names', () => {
  const names = [
    '20260101T000000Z',
    '20260103T000000Z',
    '20260102T000000Z',
    'notes.txt',
    '20260104T000000Z.tar.gz.gpg',
  ];
  assert.deepEqual(pruneList(names, 2), ['20260101T000000Z']);
  assert.deepEqual(pruneList(names, 7), []);
  assert.deepEqual(pruneList(names, 0).length, 3);
});

test('stampOf is a sortable UTC stamp', () => {
  assert.equal(stampOf(new Date('2026-12-17T10:15:30.123Z')), '20261217T101530Z');
});

test('only the local-vm data namespace is allowed', () => {
  assertAllowedNamespace('taxfiller-data');
  for (const ns of ['taxfiller-prod-data', 'taxfiller-staging-data', 'taxfiller', 'default'])
    assert.throws(() => assertAllowedNamespace(ns), /refused/);
});

test('parseBuckets and parseObjects read S3 XML', () => {
  assert.deepEqual(
    parseBuckets(
      '<ListAllMyBucketsResult><Buckets><Bucket><Name>documents</Name></Bucket><Bucket><Name>returns</Name></Bucket></Buckets></ListAllMyBucketsResult>',
    ),
    ['documents', 'returns'],
  );
  const xml =
    '<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>tok</NextContinuationToken><Contents><Key>a/b&amp;c.pdf</Key><Size>12</Size></Contents></ListBucketResult>';
  assert.deepEqual(parseObjects(xml), { keys: [{ key: 'a/b&c.pdf', size: 12 }], next: 'tok' });
  assert.equal(
    parseObjects('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>').next,
    null,
  );
});

test('SigV4 signer matches the AWS documented GET Object example', () => {
  const r = signRequest({
    method: 'GET',
    host: 'examplebucket.s3.amazonaws.com',
    uriPath: '/test.txt',
    headers: { range: 'bytes=0-9' },
    payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    accessKey: 'AKIAIOSFODNN7EXAMPLE',
    secretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    amzDate: '20130524T000000Z',
  });
  assert.match(
    r.authorization,
    /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/,
  );
});

test('formatReport prints counts and timings only', () => {
  const report = formatReport({
    stamp: '20261217T101530Z',
    source: 'compose',
    databases: [
      {
        name: 'filing',
        dumpBytes: 2097152,
        flyway: true,
        counts: { ok: true, warn: false, tables: 4, rows: 120, mismatches: [] },
      },
    ],
    s3: { buckets: 2, objects: 3, bytes: 1048576, listingOk: true, sampleOk: 3, sampleSize: 3 },
    warnings: false,
    pass: true,
    timings: {
      backup: 5000,
      backupPg: 3000,
      backupS3: 2000,
      restore: 9000,
      targetStart: 4000,
      restorePg: 3000,
      restoreS3: 2000,
      verify: 1000,
    },
  });
  assert.match(report, /filing\s+4\s+120\s+2\.0 MiB\s+match\s+match/);
  assert.match(report, /3\/3 checksums match/);
  assert.match(report, /RTO measured 10\.0s/);
  assert.match(report, /result: PASS$/);
});
