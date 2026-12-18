#!/usr/bin/env node
// Backup, restore and rehearsal for PostgreSQL (one custom-format dump per service database) and the S3-compatible
// object store (a mirror of every bucket). Runbook: docs/operations/backup-restore.md.
//
//   pnpm backup                       one backup of the local compose stack into backups/<stamp>/
//   pnpm backup:restore [stamp]       restore into a FRESH throwaway PostgreSQL + object-store container and verify;
//                                     the target stays up (pnpm backup:cleanup removes it)
//   pnpm backup:rehearse              backup -> restore -> verify -> remove the target; prints the report
//   pnpm backup:prune                 keep the newest BACKUP_KEEP (default 7) backups
//   pnpm backup:cleanup [stamp]       remove the throwaway containers of a rehearsal (all of them without a stamp)
//
// Options: --source compose|k3s (k3s: local-vm namespace taxfiller-data only), --encrypt (gpg or age archive),
//          --keep (rehearse: leave the target running), --offsite (after --encrypt: copy the archive off the machine,
//          verify it, prune; settings BACKUP_OFFSITE_*, see scripts/backup-offsite.mjs and deploy/backup-offsite.env.example).
//          Environment: BACKUP_DIR (default <repo>/backups),
//          BACKUP_KEEP, BACKUP_PG_CONTAINER, S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, POSTGRES_SUPERUSER,
//          BACKUP_GPG_PASSPHRASE_FILE, BACKUP_AGE_RECIPIENT, BACKUP_SAMPLE (objects checked, default 20).
// The scripts only read the source. They never write to the running databases or to the source bucket.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { dockerArgv, linuxArgv, linuxScript, linuxSpawn, root, target } from './lib/linux-host.mjs';
import {
  assertAllowedNamespace,
  compareCounts,
  flywayAllMatch,
  formatReport,
  parseCounts,
  parseFlyway,
  pickSample,
  pruneList,
  stampOf,
  STAMP_RE,
  THROWAWAY_PREFIX,
} from './lib/backup-lib.mjs';
import { S3Lite } from './lib/s3-lite.mjs';
import { runOffsite } from './backup-offsite.mjs';

const PG_IMAGE = 'postgres:16-alpine';
const S3_IMAGE = 'chrislusf/seaweedfs:latest';
const NS = 'taxfiller-data';
const backupRoot = process.env.BACKUP_DIR
  ? path.resolve(process.env.BACKUP_DIR)
  : path.join(root, 'backups');
const pgUser = process.env.POSTGRES_SUPERUSER ?? 'postgres';
const now = () => Date.now();
const log = (m) => console.error(`[backup] ${m}`);

/** Path as the Linux host (where Docker runs) sees it. */
function hostPath(p) {
  if (target().kind !== 'wsl') return p;
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(p);
  if (!m) throw new Error(`cannot map ${p} into WSL`);
  return `/mnt/${m[1].toLowerCase()}/${m[2].replaceAll('\\', '/')}`;
}

/** Runs [cmd, args]; resolves {code, out, err}; stdout goes to `outFile` when given; `input` is written to stdin. */
function run([cmd, args], { input = null, outFile = null } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, {
      stdio: ['pipe', outFile ? 'pipe' : 'pipe', 'pipe'],
      windowsHide: true,
    });
    const out = [];
    const err = [];
    p.stderr.on('data', (c) => err.push(c));
    const done = outFile
      ? pipeline(p.stdout, createWriteStream(outFile))
      : (p.stdout.on('data', (c) => out.push(c)), Promise.resolve());
    p.on('error', reject);
    p.on('close', async (code) => {
      await done.catch(reject);
      resolve({
        code,
        out: Buffer.concat(out).toString('utf8'),
        err: Buffer.concat(err).toString('utf8'),
      });
    });
    p.stdin.on('error', () => {});
    p.stdin.end(input ?? undefined);
  });
}
const docker = (args, o) => run(dockerArgv(args), o);
async function must(r, what) {
  const res = await r;
  if (res.code !== 0)
    throw new Error(
      `${what} failed (exit ${res.code}): ${res.err.trim().split('\n').slice(-3).join(' | ')}`,
    );
  return res;
}

// ---- the source: a compose container or the local-vm pod (read-only use) --------------------------------------

// kubectl reads ~/.kube/config itself
function kubectlArgv(args) {
  return linuxArgv(['kubectl', ...args]);
}

function k3sExec(argv, o) {
  return run(
    kubectlArgv(['-n', NS, 'exec', '-i', 'postgres-0', '-c', 'postgres', '--', ...argv]),
    o,
  );
}

async function composePostgresName() {
  if (process.env.BACKUP_PG_CONTAINER) return process.env.BACKUP_PG_CONTAINER;
  const r = await must(
    docker([
      'ps',
      '--filter',
      'label=com.docker.compose.service=postgres',
      '--format',
      '{{.Names}}',
    ]),
    'finding the compose postgres container',
  );
  const first = r.out.split(/\r?\n/).find(Boolean);
  if (!first)
    throw new Error('no running compose postgres container; start it with: pnpm infra:up');
  return first.trim();
}

async function composeExec(argv, o) {
  return docker(['exec', '-i', await composePostgresName(), ...argv], o);
}

function sourceFor(kind) {
  if (kind === 'k3s') {
    assertAllowedNamespace(NS);
    return { kind, exec: k3sExec, label: `k3s ${NS}/postgres-0`, kubectl: kubectlArgv };
  }
  return { kind: 'compose', label: 'docker compose stack', exec: composeExec };
}

const psql = (src, db, sql) =>
  must(
    src.exec(
      ['psql', '-U', pgUser, '-d', db, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
      { input: sql },
    ),
    `psql ${db}`,
  ).then((r) => r.out);

const COUNTS_SQL = `select table_schema || '.' || table_name || '|' ||
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
from information_schema.tables where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema') order by 1;`;

async function tableCounts(src, db) {
  return parseCounts(await psql(src, db, COUNTS_SQL));
}

/** Flyway history of every schema that has one (a schema per test run may exist next to public): {schema: rows[]} or null. */
async function flywayRows(src, db) {
  const schemas = (
    await psql(
      src,
      db,
      "select table_schema from information_schema.tables where table_name = 'flyway_schema_history' order by 1;",
    )
  )
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (schemas.length === 0) return null;
  const out = {};
  for (const schema of schemas) {
    const sql = `select installed_rank || ':' || coalesce(version, '') || ':' || coalesce(checksum::text, '') || ':' || success from "${schema}".flyway_schema_history order by installed_rank;`;
    out[schema] = parseFlyway(await psql(src, db, sql));
  }
  return out;
}

async function listDatabases(src) {
  const out = await psql(
    src,
    'postgres',
    "select datname from pg_database where not datistemplate and datname <> 'postgres' order by 1;",
  );
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => /^[a-z][a-z0-9_]*$/.test(s));
}

// ---- object store ---------------------------------------------------------------------------------------------

async function k3sSecretValue(src, key) {
  const r = await must(
    run(
      src.kubectl([
        '-n',
        NS,
        'get',
        'secret',
        'data-credentials',
        '-o',
        'jsonpath={.data.' + key + '}',
      ]),
    ),
    'reading the S3 key',
  );
  return Buffer.from(r.out.trim(), 'base64').toString('utf8');
}

async function s3Credentials(kind) {
  const env = {
    endpoint: process.env.S3_ENDPOINT,
    accessKey: process.env.S3_ACCESS_KEY,
    secretKey: process.env.S3_SECRET_KEY,
  };
  if (env.accessKey && env.secretKey)
    return { endpoint: env.endpoint ?? 'http://localhost:8333', ...env };
  if (kind === 'k3s') {
    const src = sourceFor('k3s');
    return {
      endpoint: 'http://127.0.0.1:18333',
      accessKey: await k3sSecretValue(src, 'S3_ACCESS_KEY'),
      secretKey: await k3sSecretValue(src, 'S3_SECRET_KEY'),
    };
  }
  const dev = JSON.parse(readFileSync(path.join(root, 'infra/seaweedfs/s3.json'), 'utf8'))
    .identities[0].credentials[0];
  return {
    endpoint: env.endpoint ?? 'http://localhost:8333',
    accessKey: dev.accessKey,
    secretKey: dev.secretKey,
  };
}

async function mirrorBuckets(s3, dir) {
  const buckets = {};
  for (const b of await s3.listBuckets()) {
    buckets[b] = {};
    for (const { key } of await s3.listObjects(b)) {
      buckets[b][key] = await s3.download(b, key, path.join(dir, 's3', b, ...key.split('/')));
    }
  }
  return buckets;
}

/** kubectl port-forward of the local-vm object store to 127.0.0.1:18333 (the VM forwards localhost to Windows). */
async function portForward(src) {
  const [cmd, args] = src.kubectl(['-n', NS, 'port-forward', 'svc/seaweedfs', '18333:8333']);
  const p = spawn(cmd, args, { stdio: 'ignore', windowsHide: true });
  p.on('error', () => {});
  await waitFor(
    () =>
      fetch('http://127.0.0.1:18333/').then(
        () => true,
        () => false,
      ),
    'the port-forward',
  );
  return p;
}

// ---- backup ---------------------------------------------------------------------------------------------------

async function sha256File(file) {
  const h = createHash('sha256');
  await pipeline(createReadStream(file), h);
  return h.digest('hex');
}

export async function backup(kind) {
  const src = sourceFor(kind);
  const stamp = stampOf();
  const dir = path.join(backupRoot, stamp);
  await mkdir(path.join(dir, 'pg'), { recursive: true });
  const t0 = now();
  log(`source: ${src.label}; writing ${path.relative(root, dir)}`);

  // roles (with password hashes: the folder is a secret) so a restore into an empty server works
  await must(
    src.exec(['pg_dumpall', '-U', pgUser, '--globals-only'], {
      outFile: path.join(dir, 'pg', 'globals.sql'),
    }),
    'pg_dumpall --globals-only',
  );
  const databases = {};
  for (const db of await listDatabases(src)) {
    const file = path.join(dir, 'pg', `${db}.dump`);
    const before = await tableCounts(src, db);
    await must(
      src.exec(['pg_dump', '-U', pgUser, '--format=custom', '--create', db], { outFile: file }),
      `pg_dump ${db}`,
    );
    const after = await tableCounts(src, db);
    databases[db] = {
      bytes: (await stat(file)).size,
      sha256: await sha256File(file),
      before,
      after,
      flyway: await flywayRows(src, db),
    };
  }
  const tPg = now() - t0;

  const tS3start = now();
  const creds = await s3Credentials(kind);
  const forward = kind === 'k3s' ? await portForward(src) : null;
  let buckets;
  try {
    buckets = await mirrorBuckets(new S3Lite(creds), dir);
  } finally {
    forward?.kill();
  }
  const tS3 = now() - tS3start;

  const manifest = {
    version: 1,
    stamp,
    source: kind,
    startedAt: new Date(t0).toISOString(),
    finishedAt: new Date().toISOString(),
    timings: { backup: now() - t0, backupPg: tPg, backupS3: tS3 },
    databases,
    buckets,
  };
  await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  log(`backup ${stamp} done in ${((now() - t0) / 1000).toFixed(1)}s`);
  return { stamp, dir, manifest };
}

// ---- optional encryption of the archive -----------------------------------------------------------------------

function q(s) {
  return `'${String(s).replaceAll("'", "'\\''")}'`;
}

/** tar + gpg (symmetric, passphrase file) or age (recipient) of a backup folder; removes nothing. Returns the archive path or null. */
export async function encryptArchive(stamp) {
  const age = process.env.BACKUP_AGE_RECIPIENT;
  const pass = process.env.BACKUP_GPG_PASSPHRASE_FILE;
  if (!age && !pass) {
    log(
      'not encrypted: set BACKUP_AGE_RECIPIENT (age) or BACKUP_GPG_PASSPHRASE_FILE (gpg); the folder holds role hashes and documents, keep it on an encrypted disk',
    );
    return null;
  }
  const dirH = hostPath(backupRoot);
  const enc = age
    ? `age -r ${q(age)}`
    : `gpg --batch --yes --pinentry-mode loopback --passphrase-file ${q(hostPath(path.resolve(pass)))} --symmetric --cipher-algo AES256`;
  const ext = age ? 'tar.gz.age' : 'tar.gz.gpg';
  const r = linuxScript(
    `set -euo pipefail\ncd ${q(dirH)}\ntar -czf - ${q(stamp)} | ${enc} -o ${q(`${stamp}.${ext}`)}\n`,
    { encoding: 'utf8' },
  );
  if (r.status !== 0)
    throw new Error(
      `encryption failed (${age ? 'age' : 'gpg'} installed on the Linux host?): ${String(r.stderr).trim().split('\n').slice(-2).join(' | ')}`,
    );
  log(`encrypted archive backups/${stamp}.${ext}`);
  return path.join(backupRoot, `${stamp}.${ext}`);
}

/** Unpacks an encrypted archive next to itself (folder <stamp>); returns the stamp. */
function decryptArchive(file) {
  const age = file.endsWith('.age');
  const identity = process.env.BACKUP_AGE_IDENTITY;
  const pass = process.env.BACKUP_GPG_PASSPHRASE_FILE;
  const dec = age
    ? `age -d -i ${q(hostPath(path.resolve(identity ?? '')))}`
    : `gpg --batch --pinentry-mode loopback --passphrase-file ${q(hostPath(path.resolve(pass ?? '')))} -d`;
  const r = linuxScript(
    `set -euo pipefail\ncd ${q(hostPath(backupRoot))}\n${dec} ${q(path.basename(file))} | tar -xzf -\n`,
    { encoding: 'utf8' },
  );
  if (r.status !== 0)
    throw new Error(
      `decryption failed: ${String(r.stderr).trim().split('\n').slice(-2).join(' | ')}`,
    );
  return path.basename(file).split('.')[0];
}

// ---- restore into a fresh throwaway target --------------------------------------------------------------------

async function waitFor(fn, what, tries = 90) {
  for (let i = 0; i < tries; i++) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function dockerExecIn(container, argv, o) {
  return docker(['exec', '-i', container, ...argv], o);
}

async function startTarget(stamp, dir) {
  const pgName = `${THROWAWAY_PREFIX}-pg-${stamp}`;
  const s3Name = `${THROWAWAY_PREFIX}-s3-${stamp}`;
  const label = `taxfiller.rehearsal=${stamp}`;
  await must(
    docker([
      'run',
      '-d',
      '--name',
      pgName,
      '--label',
      label,
      '-e',
      'POSTGRES_PASSWORD=rehearsal-only',
      '-v',
      `${hostPath(dir)}:/backup:ro`,
      PG_IMAGE,
    ]),
    'starting the throwaway PostgreSQL',
  );
  await must(
    docker([
      'run',
      '-d',
      '--name',
      s3Name,
      '--label',
      label,
      '-p',
      '127.0.0.1::8333',
      '-v',
      `${hostPath(path.join(root, 'infra/seaweedfs/s3.json'))}:/etc/seaweedfs/s3.json:ro`,
      S3_IMAGE,
      'server',
      '-dir=/data',
      '-s3',
      '-s3.config=/etc/seaweedfs/s3.json',
      '-volume.max=50',
    ]),
    'starting the throwaway object store',
  );
  const pgExec = dockerExecIn.bind(null, pgName);
  // the image starts a temporary server first for its init, so wait until a TCP connection works and stays up
  await waitFor(
    async () => (await pgExec(['pg_isready', '-h', 'localhost', '-U', 'postgres'])).code === 0,
    'the throwaway PostgreSQL',
  );
  const port = (
    await must(docker(['port', s3Name, '8333/tcp']), 'reading the throwaway object-store port')
  ).out
    .split(/\r?\n/)[0]
    .split(':')
    .pop()
    .trim();
  const creds = await s3Credentials('compose');
  const s3 = new S3Lite({ ...creds, endpoint: `http://127.0.0.1:${port}` });
  await waitFor(
    async () =>
      s3.listBuckets().then(
        () => true,
        () => false,
      ),
    'the throwaway object store',
  );
  return { pgName, s3Name, pgExec, s3 };
}

export async function cleanup(stamp = null) {
  const filter = stamp ? `label=taxfiller.rehearsal=${stamp}` : 'label=taxfiller.rehearsal';
  const r = await must(
    docker(['ps', '-a', '--filter', filter, '--format', '{{.Names}}']),
    'listing throwaway containers',
  );
  const names = r.out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((n) => n.startsWith(`${THROWAWAY_PREFIX}-`));
  for (const n of names) await docker(['rm', '-f', '-v', n]);
  log(`removed ${names.length} throwaway container(s)`);
}

export async function restore(dir, manifest) {
  const t0 = now();
  const tgt = await startTarget(manifest.stamp, dir);
  const tTarget = now() - t0;

  const tPg0 = now();
  // roles may already exist (postgres): their errors are expected, the databases below are not allowed to fail
  await tgt.pgExec(['psql', '-U', 'postgres', '-X', '-q', '-f', '/backup/pg/globals.sql']);
  for (const db of Object.keys(manifest.databases)) {
    await must(
      tgt.pgExec([
        'pg_restore',
        '-U',
        'postgres',
        '--create',
        '--exit-on-error',
        '-d',
        'postgres',
        `/backup/pg/${db}.dump`,
      ]),
      `pg_restore ${db}`,
    );
  }
  const tPg = now() - tPg0;

  const tS30 = now();
  for (const [bucket, objects] of Object.entries(manifest.buckets)) {
    await tgt.s3.createBucket(bucket);
    for (const key of Object.keys(objects))
      await tgt.s3.uploadFile(bucket, key, path.join(dir, 's3', bucket, ...key.split('/')));
  }
  return {
    tgt,
    timings: { restore: now() - t0, targetStart: tTarget, restorePg: tPg, restoreS3: now() - tS30 },
  };
}

// ---- verification ---------------------------------------------------------------------------------------------

export async function verify(dir, manifest, tgt) {
  const t0 = now();
  const dst = { exec: tgt.pgExec };
  const databases = [];
  for (const [name, m] of Object.entries(manifest.databases)) {
    const dumpOk = (await sha256File(path.join(dir, 'pg', `${name}.dump`))) === m.sha256;
    const restored = await tableCounts(dst, name);
    const counts = compareCounts(m.before, m.after, restored);
    const fw =
      m.flyway === null ? null : flywayAllMatch(m.flyway, (await flywayRows(dst, name)) ?? {});
    databases.push({ name, dumpBytes: m.bytes, dumpOk, counts, flyway: fw });
  }
  let objects = 0;
  let bytes = 0;
  let listingOk = true;
  const all = [];
  for (const [bucket, objs] of Object.entries(manifest.buckets)) {
    const listed = await tgt.s3.listObjects(bucket);
    const want = Object.keys(objs).sort();
    listingOk &&=
      JSON.stringify(listed.map((o) => o.key).sort()) === JSON.stringify(want) &&
      listed.every((o) => o.size === objs[o.key].size);
    for (const k of want) {
      objects += 1;
      bytes += objs[k].size;
      all.push(`${bucket}/${k}`);
    }
  }
  const sample = pickSample(all, Number(process.env.BACKUP_SAMPLE ?? 20), manifest.stamp);
  let sampleOk = 0;
  for (const id of sample) {
    const i = id.indexOf('/');
    const bucket = id.slice(0, i);
    const key = id.slice(i + 1);
    if ((await tgt.s3.checksum(bucket, key)) === manifest.buckets[bucket][key].sha256)
      sampleOk += 1;
  }
  const warnings = databases.some((d) => d.counts.warn);
  const pass =
    databases.every((d) => d.dumpOk && d.counts.ok && d.flyway !== false) &&
    listingOk &&
    sampleOk === sample.length;
  return {
    databases,
    warnings,
    pass,
    s3: {
      buckets: Object.keys(manifest.buckets).length,
      objects,
      bytes,
      listingOk,
      sampleOk,
      sampleSize: sample.length,
    },
    verify: now() - t0,
  };
}

// ---- commands -------------------------------------------------------------------------------------------------

async function loadBackup(arg) {
  let stamp = arg;
  if (!stamp) {
    const names = (await readdir(backupRoot).catch(() => []))
      .filter((n) => STAMP_RE.test(n))
      .sort();
    stamp = names.at(-1);
    if (!stamp) throw new Error(`no backup in ${backupRoot}; run pnpm backup first`);
  }
  if (/\.(gpg|age)$/.test(stamp)) stamp = decryptArchive(path.resolve(backupRoot, stamp));
  const dir = path.join(backupRoot, stamp);
  const manifest = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'));
  return { dir, manifest };
}

async function restoreAndVerify({ dir, manifest }, { keep }) {
  const { tgt, timings } = await restore(dir, manifest);
  try {
    const v = await verify(dir, manifest, tgt);
    const report = {
      stamp: manifest.stamp,
      source: manifest.source,
      databases: v.databases,
      s3: v.s3,
      warnings: v.warnings,
      pass: v.pass,
      timings: { ...manifest.timings, ...timings, verify: v.verify },
    };
    await writeFile(path.join(dir, 'rehearsal-report.json'), JSON.stringify(report, null, 2));
    console.log(formatReport(report));
    if (!keep) await cleanup(manifest.stamp);
    else
      console.log(
        `target kept: containers ${tgt.pgName} and ${tgt.s3Name}; remove with: pnpm backup:cleanup ${manifest.stamp}`,
      );
    return report.pass;
  } catch (e) {
    await cleanup(manifest.stamp);
    throw e;
  }
}

function hasFlag(rest, n) {
  return rest.includes(`--${n}`);
}

function optionValue(rest, n) {
  return rest.includes(`--${n}`) ? rest[rest.indexOf(`--${n}`) + 1] : null;
}

async function pruneBackups() {
  const keep = Number(process.env.BACKUP_KEEP ?? 7);
  const names = await readdir(backupRoot).catch(() => []);
  const doomed = pruneList(
    names.filter((n) => STAMP_RE.test(n)),
    keep,
  );
  for (const n of doomed) {
    await rm(path.join(backupRoot, n), { recursive: true, force: true });
    for (const ext of ['tar.gz.gpg', 'tar.gz.age'])
      await rm(path.join(backupRoot, `${n}.${ext}`), { force: true });
  }
  log(
    `kept ${Math.min(keep, names.filter((n) => STAMP_RE.test(n)).length)}, removed ${doomed.length}`,
  );
}

/** backup [--encrypt] [--offsite]: an unencrypted archive never goes off the machine (backup-offsite.mjs checks again). */
async function backupCommand(kind, encrypt, offsite) {
  if (offsite && !encrypt)
    throw new Error('--offsite needs --encrypt: an unencrypted backup never leaves the machine');
  const b = await backup(kind);
  const archive = encrypt ? await encryptArchive(b.stamp) : null;
  if (!offsite) return 0;
  if (!archive)
    throw new Error(
      '--offsite refused: no encrypted archive (set BACKUP_AGE_RECIPIENT or BACKUP_GPG_PASSPHRASE_FILE)',
    );
  return runOffsite({ archive });
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const flag = hasFlag.bind(null, rest);
  const opt = optionValue.bind(null, rest);
  const positional = rest.filter(
    (a, i) => !a.startsWith('--') && !(i > 0 && rest[i - 1] === '--source'),
  )[0];
  const kind = opt('source') ?? 'compose';
  const stop = target().kind === 'wsl' ? keepAwake() : () => {};
  try {
    switch (cmd) {
      case 'backup':
        return backupCommand(kind, flag('encrypt'), flag('offsite'));
      case 'restore':
        return (await restoreAndVerify(await loadBackup(positional), { keep: true })) ? 0 : 1;
      case 'rehearse': {
        const b = await backup(kind);
        if (flag('encrypt')) await encryptArchive(b.stamp);
        return (await restoreAndVerify(b, { keep: flag('keep') })) ? 0 : 1;
      }
      case 'prune':
        await pruneBackups();
        return 0;
      case 'cleanup':
        await cleanup(positional ?? null);
        return 0;
      default:
        console.error(
          'usage: node scripts/backup.mjs backup|restore [stamp]|rehearse|prune|cleanup [stamp] [--source compose|k3s] [--encrypt] [--keep]',
        );
        return 2;
    }
  } finally {
    stop();
  }
}

function keepAwake() {
  const p = linuxSpawn(['sleep', '3600'], { stdio: 'ignore', windowsHide: true });
  p.on('error', () => {});
  return () => p.kill();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (c) => process.exit(c),
    (e) => {
      console.error(`[backup] ${e.message}`);
      process.exit(1);
    },
  );
}
