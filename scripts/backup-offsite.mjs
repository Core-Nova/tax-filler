#!/usr/bin/env node
// Off-machine copy of an ENCRYPTED backup archive (OP10). Runbook: docs/operations/backup-restore.md.
//
//   pnpm backup:offsite [archive] [--dry-run]     copy the newest (or the given) encrypted archive, verify it, prune
//   pnpm backup -- --encrypt --offsite            the same, right after the backup
//
// Hard rules: an unencrypted archive is never copied (name AND first bytes are checked); the destination must state
// where it is (BACKUP_OFFSITE_LOCATION, which must say EU: documented, not verified); the copy counts only after the
// bytes were read back from the destination and size and sha256 equal the source. Exit code is non-zero on any failure.
// Settings: environment, or the git-ignored file BACKUP_OFFSITE_ENV_FILE (default deploy/backup-offsite.env); the
// environment wins. Secrets are never printed. Names: see deploy/backup-offsite.env.example.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { copyFile, mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { S3Destination } from './backup-offsite-s3.mjs';
import { STAMP_RE } from './lib/backup-lib.mjs';
import { root } from './lib/linux-host.mjs';

const log = (m) => console.error(`[offsite] ${m}`);
export const ARCHIVE_RE = /^(\d{8}T\d{6}Z)\.tar\.gz\.(gpg|age)$/;
const DEFAULT_KEEP = 14;

// ---- the hard rule: only encrypted archives leave the machine -----------------------------------------------

/** True when the first bytes are an age header, an OpenPGP packet (binary SKESK/PKESK) or an ASCII-armored message. */
export function looksEncrypted(head, ext) {
  if (ext === 'age') return head.subarray(0, 19).toString('latin1') === 'age-encryption.org/';
  if (head.subarray(0, 27).toString('latin1').startsWith('-----BEGIN PGP MESSAGE')) return true;
  return [0x8c, 0x84, 0x85, 0xc1, 0xc3].includes(head[0]);
}

export async function assertEncryptedArchive(file) {
  const m = ARCHIVE_RE.exec(path.basename(file));
  if (!m)
    throw new Error(
      `${path.basename(file)} refused: only <stamp>.tar.gz.gpg or <stamp>.tar.gz.age leave the machine (run the backup with --encrypt)`,
    );
  const fh = await open(file, 'r');
  try {
    const head = Buffer.alloc(32);
    const { bytesRead } = await fh.read(head, 0, 32, 0);
    if (!looksEncrypted(head.subarray(0, bytesRead), m[2]))
      throw new Error(
        `${path.basename(file)} refused: the content is not a ${m[2]} message, so it is treated as unencrypted`,
      );
  } finally {
    await fh.close();
  }
  return m[1];
}

// ---- configuration ----------------------------------------------------------------------------------------------

/** KEY=VALUE lines (no export, no interpolation); `#` comments and blank lines ignored; quotes stripped. */
export function parseEnvFile(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

function readEnvFile(env) {
  const file = env.BACKUP_OFFSITE_ENV_FILE
    ? path.resolve(env.BACKUP_OFFSITE_ENV_FILE)
    : path.join(root, 'deploy', 'backup-offsite.env');
  if (!existsSync(file)) {
    if (env.BACKUP_OFFSITE_ENV_FILE) throw new Error('BACKUP_OFFSITE_ENV_FILE does not exist');
    return {};
  }
  return parseEnvFile(readFileSync(file, 'utf8'));
}

function need(v, name) {
  if (!v) throw new Error(`${name} is not set (see deploy/backup-offsite.env.example)`);
  return v;
}

const pick = (env, fileValues, n) => env[n] || fileValues[n];

/** Validated settings from the environment (over the env file): {kind, location, keep, ...destination fields}. */
export function loadConfig(env = process.env, fileValues = readEnvFile(env)) {
  const get = pick.bind(null, env, fileValues);
  const kind = get('BACKUP_OFFSITE_KIND');
  const location = need(get('BACKUP_OFFSITE_LOCATION'), 'BACKUP_OFFSITE_LOCATION');
  if (!/\bEU\b|\bEEA\b/i.test(location))
    throw new Error(
      'BACKUP_OFFSITE_LOCATION must state an EU location, for example "EU, Frankfurt, <provider>"',
    );
  const keep = Number(get('BACKUP_OFFSITE_KEEP') ?? DEFAULT_KEEP);
  if (!Number.isInteger(keep) || keep < 1)
    throw new Error('BACKUP_OFFSITE_KEEP must be a whole number of at least 1');
  if (kind === 'fs')
    return { kind, location, keep, path: need(get('BACKUP_OFFSITE_PATH'), 'BACKUP_OFFSITE_PATH') };
  if (kind === 's3')
    return {
      kind,
      location,
      keep,
      endpoint: need(get('BACKUP_OFFSITE_S3_ENDPOINT'), 'BACKUP_OFFSITE_S3_ENDPOINT'),
      bucket: need(get('BACKUP_OFFSITE_S3_BUCKET'), 'BACKUP_OFFSITE_S3_BUCKET'),
      prefix: get('BACKUP_OFFSITE_S3_PREFIX') ?? '',
      region: need(get('BACKUP_OFFSITE_S3_REGION'), 'BACKUP_OFFSITE_S3_REGION'),
      accessKey: need(get('BACKUP_OFFSITE_S3_ACCESS_KEY'), 'BACKUP_OFFSITE_S3_ACCESS_KEY'),
      secretKey: need(get('BACKUP_OFFSITE_S3_SECRET_KEY'), 'BACKUP_OFFSITE_S3_SECRET_KEY'),
    };
  throw new Error('BACKUP_OFFSITE_KIND must be fs or s3');
}

// ---- destinations: one small interface (describe, put, stat, list, remove) ------------------------------------

export async function sha256File(file) {
  const h = createHash('sha256');
  await pipeline(createReadStream(file), h);
  return h.digest('hex');
}

export class FsDestination {
  constructor(dir) {
    this.dir = path.resolve(dir);
    this.kind = 'fs';
  }

  describe() {
    return `folder ${this.dir}`;
  }

  async put(file, name) {
    await mkdir(this.dir, { recursive: true });
    const tmp = path.join(this.dir, `${name}.partial`);
    try {
      await copyFile(file, tmp);
      await rename(tmp, path.join(this.dir, name));
    } catch (e) {
      await rm(tmp, { force: true });
      throw e;
    }
  }

  async stat(name) {
    const file = path.join(this.dir, name);
    return { size: (await stat(file)).size, sha256: await sha256File(file) };
  }

  async list() {
    return readdir(this.dir).catch(() => []);
  }

  async remove(name) {
    await rm(path.join(this.dir, name), { force: true });
  }
}

export function destinationFor(cfg) {
  return cfg.kind === 'fs' ? new FsDestination(cfg.path) : new S3Destination(cfg);
}

// ---- the copy -----------------------------------------------------------------------------------------------------

/** Archive names to delete so that the newest `keep` remain; other files in the destination are never listed. */
export function retentionList(names, keep) {
  const archives = names.filter((n) => ARCHIVE_RE.test(n) && STAMP_RE.test(n.split('.')[0])).sort();
  return archives.slice(0, Math.max(0, archives.length - keep));
}

/**
 * Copies one archive, reads it back and compares, then applies retention. `dest` implements the interface above.
 * Returns {copied, verified, removed:[names]}; throws on any failure (the caller maps that to the exit code).
 */
export async function offsiteCopy(dest, archive, { keep, dryRun = false, say = log }) {
  const stamp = await assertEncryptedArchive(archive);
  const name = path.basename(archive);
  const size = (await stat(archive)).size;
  const sha256 = await sha256File(archive);
  if (dryRun) {
    const doomed = retentionList([...(await dest.list()), name], keep).filter((n) => n !== name);
    say(
      `dry run: would copy ${name} (${size} bytes) to ${dest.describe()} and remove ${doomed.length} old archive(s)`,
    );
    return { copied: false, verified: false, removed: [], stamp };
  }
  say(`copying ${name} (${size} bytes) to ${dest.describe()}`);
  await dest.put(archive, name, { size, sha256 });
  const back = await dest.stat(name);
  if (back.size !== size || back.sha256 !== sha256) {
    await dest.remove(name).catch(() => {});
    throw new Error(
      `verification of ${name} failed: size or sha256 read back from the destination differs; the bad copy was removed`,
    );
  }
  say(`verified ${name}: size and sha256 read back equal the source`);
  const doomed = retentionList(await dest.list(), keep).filter((n) => n !== name);
  for (const n of doomed) await dest.remove(n);
  say(`kept the newest ${keep}, removed ${doomed.length}`);
  return { copied: true, verified: true, removed: doomed, stamp };
}

/** The newest encrypted archive in `dir`, or throws. */
export async function newestArchive(dir) {
  const names = (await readdir(dir).catch(() => [])).filter((n) => ARCHIVE_RE.test(n)).sort();
  if (names.length === 0)
    throw new Error(`no encrypted archive in ${dir}; run pnpm backup -- --encrypt first`);
  return path.join(dir, names.at(-1));
}

/** Entry used by backup.mjs and the CLI: loads the config, copies, returns 0 or throws. */
export async function runOffsite({ archive, dryRun = false, env = process.env }) {
  const cfg = loadConfig(env);
  await offsiteCopy(destinationFor(cfg), archive, { keep: cfg.keep, dryRun });
  return 0;
}

async function main(argv) {
  const dryRun = argv.includes('--dry-run');
  const given = argv.find((a) => !a.startsWith('--'));
  const dir = process.env.BACKUP_DIR
    ? path.resolve(process.env.BACKUP_DIR)
    : path.join(root, 'backups');
  const archive = given ? path.resolve(given) : await newestArchive(dir);
  return runOffsite({ archive, dryRun });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (c) => process.exit(c),
    (e) => {
      console.error(`[offsite] ${e.message}`);
      process.exit(1);
    },
  );
}
