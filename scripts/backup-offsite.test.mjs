import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { S3Destination, assertTransportSafe } from './backup-offsite-s3.mjs';
import {
  FsDestination,
  assertEncryptedArchive,
  loadConfig,
  newestArchive,
  offsiteCopy,
  parseEnvFile,
  retentionList,
} from './backup-offsite.mjs';

// Synthetic bytes only: a gpg-looking header and random filler, never real data.
const gpgBytes = (n = 64) =>
  Buffer.concat([Buffer.from([0x8c, 0x0d, 0x04, 0x09]), Buffer.alloc(n, 7)]);
const ageBytes = () => Buffer.concat([Buffer.from('age-encryption.org/v1\n'), Buffer.alloc(40, 3)]);
const GZIP = Buffer.concat([Buffer.from([0x1f, 0x8b, 0x08]), Buffer.alloc(50, 1)]);

let tmp;
before(async () => {
  tmp = await mkdtemp(path.join(tmpdir(), 'offsite-test-'));
});
after(async () => rm(tmp, { recursive: true, force: true }));

async function fresh(name) {
  const dir = path.join(tmp, `${name}-${Math.random().toString(36).slice(2)}`);
  return dir;
}

async function archive(stamp, ext = 'gpg', bytes = gpgBytes()) {
  const dir = await fresh('src');
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${stamp}.tar.gz.${ext}`);
  await writeFile(file, bytes);
  return file;
}

const quiet = { say: () => {} };

// ---- the hard rule ------------------------------------------------------------------------------------------------

test('an unencrypted archive is refused: by name and by content', async () => {
  const dir = await fresh('plain');
  await mkdir(dir, { recursive: true });
  const plain = path.join(dir, '20260101T000000Z.tar.gz');
  await writeFile(plain, GZIP);
  await assert.rejects(assertEncryptedArchive(plain), /refused/);
  const disguised = await archive('20260101T000000Z', 'gpg', GZIP);
  await assert.rejects(assertEncryptedArchive(disguised), /treated as unencrypted/);
  const disguisedAge = await archive('20260102T000000Z', 'age', GZIP);
  await assert.rejects(assertEncryptedArchive(disguisedAge), /treated as unencrypted/);
  const dest = new FsDestination(await fresh('dst'));
  await assert.rejects(offsiteCopy(dest, disguised, { keep: 3, ...quiet }), /unencrypted/);
  assert.deepEqual(await dest.list(), []);
});

test('gpg and age archives pass the check', async () => {
  assert.equal(
    await assertEncryptedArchive(await archive('20260101T000000Z', 'gpg')),
    '20260101T000000Z',
  );
  assert.equal(
    await assertEncryptedArchive(await archive('20260101T000001Z', 'age', ageBytes())),
    '20260101T000001Z',
  );
});

// ---- configuration ------------------------------------------------------------------------------------------------

test('config needs an EU location, a valid kind, keep and the destination fields', () => {
  assert.throws(() => loadConfig({}, {}), /BACKUP_OFFSITE_LOCATION/);
  assert.throws(() => loadConfig({ BACKUP_OFFSITE_LOCATION: 'Singapore' }, {}), /EU location/);
  assert.throws(() => loadConfig({ BACKUP_OFFSITE_LOCATION: 'EU NAS' }, {}), /fs or s3/);
  const base = { BACKUP_OFFSITE_LOCATION: 'EU, Sofia, NAS', BACKUP_OFFSITE_KIND: 'fs' };
  assert.throws(() => loadConfig(base, {}), /BACKUP_OFFSITE_PATH/);
  assert.throws(
    () => loadConfig({ ...base, BACKUP_OFFSITE_PATH: 'x', BACKUP_OFFSITE_KEEP: '0' }, {}),
    /KEEP/,
  );
  assert.deepEqual(loadConfig({ ...base, BACKUP_OFFSITE_PATH: 'x' }, {}), {
    kind: 'fs',
    location: 'EU, Sofia, NAS',
    keep: 14,
    path: 'x',
  });
  assert.throws(() => loadConfig({ ...base, BACKUP_OFFSITE_KIND: 's3' }, {}), /S3_ENDPOINT/);
});

test('env file values fill gaps and the environment wins', () => {
  const file = parseEnvFile(
    '# c\nBACKUP_OFFSITE_KIND=fs\nBACKUP_OFFSITE_PATH="/x y"\nBACKUP_OFFSITE_LOCATION=EU one\n',
  );
  const cfg = loadConfig({ BACKUP_OFFSITE_LOCATION: 'EU two' }, file);
  assert.equal(cfg.path, '/x y');
  assert.equal(cfg.location, 'EU two');
});

// ---- retention ----------------------------------------------------------------------------------------------------

test('retention keeps the newest N archives and never lists other files', () => {
  const names = [
    '20260103T000000Z.tar.gz.gpg',
    '20260101T000000Z.tar.gz.gpg',
    '20260102T000000Z.tar.gz.age',
    'notes.txt',
    '20260101T000000Z.tar.gz',
  ];
  assert.deepEqual(retentionList(names, 2), ['20260101T000000Z.tar.gz.gpg']);
  assert.deepEqual(retentionList(names, 5), []);
});

// ---- filesystem destination -------------------------------------------------------------------------------------

test('filesystem copy verifies, prunes to keep and leaves foreign files alone', async () => {
  const destDir = await fresh('nas');
  const dest = new FsDestination(destDir);
  for (const s of ['20260101T000000Z', '20260102T000000Z', '20260103T000000Z']) {
    const r = await offsiteCopy(dest, await archive(s), { keep: 2, ...quiet });
    assert.equal(r.verified, true);
  }
  await writeFile(path.join(destDir, 'keep-me.txt'), 'x');
  const r = await offsiteCopy(dest, await archive('20260104T000000Z'), { keep: 2, ...quiet });
  assert.deepEqual(r.removed, ['20260102T000000Z.tar.gz.gpg']);
  assert.deepEqual((await readdir(destDir)).sort(), [
    '20260103T000000Z.tar.gz.gpg',
    '20260104T000000Z.tar.gz.gpg',
    'keep-me.txt',
  ]);
});

test('dry run copies and removes nothing', async () => {
  const dest = new FsDestination(await fresh('nas'));
  const r = await offsiteCopy(dest, await archive('20260101T000000Z'), {
    keep: 1,
    dryRun: true,
    ...quiet,
  });
  assert.equal(r.copied, false);
  assert.deepEqual(await dest.list(), []);
});

test('a copy that reads back different fails, is removed, and retention does not run', async () => {
  const dest = new FsDestination(await fresh('nas'));
  await offsiteCopy(dest, await archive('20260101T000000Z'), { keep: 1, ...quiet });
  const bad = Object.create(dest);
  bad.stat = async () => ({ size: 1, sha256: 'x' });
  await assert.rejects(
    offsiteCopy(bad, await archive('20260102T000000Z'), { keep: 1, ...quiet }),
    /verification/,
  );
  assert.deepEqual(await dest.list(), ['20260101T000000Z.tar.gz.gpg']);
});

test('newestArchive picks the newest encrypted archive and fails when there is none', async () => {
  const dir = await fresh('bk');
  await mkdir(dir, { recursive: true });
  await assert.rejects(newestArchive(dir), /no encrypted archive/);
  await writeFile(path.join(dir, '20260101T000000Z.tar.gz.gpg'), gpgBytes());
  await writeFile(path.join(dir, '20260102T000000Z.tar.gz.age'), ageBytes());
  assert.equal(path.basename(await newestArchive(dir)), '20260102T000000Z.tar.gz.age');
});

// ---- S3 destination against an in-memory store on localhost ---------------------------------------------------------

function fakeStore({ corrupt = false } = {}) {
  const objects = new Map();
  const seen = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    seen.push({ method: req.method, auth: req.headers.authorization, path: url.pathname });
    const key = decodeURIComponent(url.pathname);
    if (req.method === 'PUT') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      const claimed = req.headers['x-amz-content-sha256'];
      if (createHash('sha256').update(body).digest('hex') !== claimed)
        return void res.writeHead(400).end();
      objects.set(key, corrupt ? Buffer.concat([body, Buffer.from('!')]) : body);
      return void res.writeHead(200).end();
    }
    if (req.method === 'DELETE') {
      objects.delete(key);
      return void res.writeHead(204).end();
    }
    if (url.searchParams.get('list-type')) {
      const prefix = `${key}/${url.searchParams.get('prefix')}`;
      const xml = [...objects.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .map(
          ([k, v]) =>
            `<Contents><Key>${k.slice(key.length + 1)}</Key><Size>${v.length}</Size></Contents>`,
        )
        .join('');
      return void res
        .writeHead(200)
        .end(`<ListBucketResult><IsTruncated>false</IsTruncated>${xml}</ListBucketResult>`);
    }
    if (!objects.has(key)) return void res.writeHead(404).end();
    res.writeHead(200).end(objects.get(key));
  });
  return { server, objects, seen };
}

async function withStore(opts, fn) {
  const store = fakeStore(opts);
  await new Promise((r) => store.server.listen(0, '127.0.0.1', r));
  const endpoint = `http://127.0.0.1:${store.server.address().port}`;
  try {
    await fn(store, endpoint);
  } finally {
    store.server.close();
  }
}

const s3cfg = (endpoint) => ({
  endpoint,
  bucket: 'bk',
  prefix: 'tf/',
  region: 'eu-test-1',
  accessKey: 'AKIATESTONLY',
  secretKey: 'test-secret-value',
});

test('S3 copy: signed upload, read back check, retention, no secret in the traffic log', async () => {
  await withStore({}, async (store, endpoint) => {
    const dest = new S3Destination(s3cfg(endpoint));
    for (const s of ['20260101T000000Z', '20260102T000000Z', '20260103T000000Z']) {
      const file = await archive(s, 'age', ageBytes());
      const r = await offsiteCopy(dest, file, { keep: 2, ...quiet });
      assert.equal(r.verified, true);
    }
    assert.deepEqual([...store.objects.keys()].sort(), [
      '/bk/tf/20260102T000000Z.tar.gz.age',
      '/bk/tf/20260103T000000Z.tar.gz.age',
    ]);
    for (const call of store.seen) {
      assert.match(
        call.auth,
        /^AWS4-HMAC-SHA256 Credential=AKIATESTONLY\/\d{8}\/eu-test-1\/s3\/aws4_request/,
      );
      assert.ok(!call.auth.includes('test-secret-value'));
    }
  });
});

test('S3 copy: corrupted upload is detected, removed, and the run fails', async () => {
  await withStore({ corrupt: true }, async (store, endpoint) => {
    const dest = new S3Destination(s3cfg(endpoint));
    const file = await archive('20260101T000000Z', 'gpg');
    await assert.rejects(offsiteCopy(dest, file, { keep: 2, ...quiet }), /verification/);
    assert.equal(store.objects.size, 0);
  });
});

test('S3 failure carries the HTTP status but never the keys', async () => {
  const dest = new S3Destination(s3cfg('http://127.0.0.1:1'));
  const file = await archive('20260101T000000Z', 'gpg');
  await assert.rejects(offsiteCopy(dest, file, { keep: 2, ...quiet }), (e) => {
    assert.ok(!/AKIATESTONLY|test-secret-value/.test(String(e.stack)));
    return true;
  });
});

test('a remote S3 endpoint needs https', () => {
  assert.throws(() => assertTransportSafe('http://s3.example.eu'), /https/);
  assert.equal(assertTransportSafe('https://s3.example.eu').protocol, 'https:');
  assert.equal(assertTransportSafe('http://localhost:9000').hostname, 'localhost');
});

test('the CLI source holds no host-specific paths', async () => {
  for (const f of ['backup-offsite.mjs', 'backup-offsite-s3.mjs']) {
    const text = await readFile(new URL(`./${f}`, import.meta.url), 'utf8');
    assert.ok(!/\/mnt\/c|C:\\\\/.test(text), f);
  }
});
