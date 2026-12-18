// `pnpm keys:status` (P07): how many sealed values each field key id still seals, per service database, so an operator
// knows when an old key can be retired (runbook 5.2). Read-only; prints ids and counts, never a value or a key.
//
//   pnpm keys:status                          the compose PostgreSQL (pnpm infra:up)
//   pnpm keys:status --k3s [namespace]        postgres-0 in a cluster namespace (default taxfiller-data) [unverified]
//   pnpm keys:status --retire <key id>        exit 1 while any value is still sealed with that id
//
// The services also log `sealed rows by key id` and set the gauge `taxfiller.sealed.rows.old_key` after every re-seal tick.
import { spawn } from 'node:child_process';
import { dockerArgv, linuxArgv } from './lib/linux-host.mjs';
import {
  blocking,
  DATABASES,
  formatReport,
  KID_COLUMNS_SQL,
  parseLines,
  prefixedSql,
} from './lib/keys-status-lib.mjs';

const pgUser = process.env.POSTGRES_SUPERUSER ?? 'postgres';

function run([cmd, args], input) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const out = [];
    const err = [];
    p.stdout.on('data', (c) => out.push(c));
    p.stderr.on('data', (c) => err.push(c));
    p.on('error', reject);
    p.on('close', (code) =>
      resolve({
        code,
        out: Buffer.concat(out).toString('utf8'),
        err: Buffer.concat(err).toString('utf8'),
      }),
    );
    p.stdin.on('error', () => {});
    p.stdin.end(input);
  });
}

async function composeContainer() {
  const r = await run(
    dockerArgv([
      'ps',
      '--filter',
      'label=com.docker.compose.service=postgres',
      '--format',
      '{{.Names}}',
    ]),
  );
  const name = r.out.split(/\r?\n/).find(Boolean);
  if (!name) throw new Error('no running compose postgres container; start it with: pnpm infra:up');
  return name.trim();
}

function psql(db) {
  return ['psql', '-U', pgUser, '-d', db, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-f', '-'];
}

async function source(args) {
  const at = args.indexOf('--k3s');
  if (at < 0) {
    const container = await composeContainer();
    return { label: 'compose', argv: (db) => dockerArgv(['exec', '-i', container, ...psql(db)]) };
  }
  const ns = args[at + 1] && !args[at + 1].startsWith('--') ? args[at + 1] : 'taxfiller-data';
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(ns)) throw new Error(`not a namespace: ${ns}`);
  return {
    label: `k3s ${ns}/postgres-0`,
    argv: (db) =>
      linuxArgv([
        'kubectl',
        '-n',
        ns,
        'exec',
        '-i',
        'postgres-0',
        '-c',
        'postgres',
        '--',
        ...psql(db),
      ]),
  };
}

async function main(args) {
  const retireAt = args.indexOf('--retire');
  const retire = retireAt >= 0 ? args[retireAt + 1] : undefined;
  const src = await source(args);
  const rows = [];
  for (const db of DATABASES) {
    const sql = db === 'identity' ? prefixedSql() : KID_COLUMNS_SQL;
    const r = await run(src.argv(db), sql);
    if (r.code !== 0) {
      console.error(
        `${db}: not read (${r.err.trim().split('\n').slice(-1)[0] ?? `exit ${r.code}`})`,
      );
      continue;
    }
    rows.push(...parseLines(db, r.out));
  }
  console.log(`sealed values per key id (${src.label})\n`);
  console.log(formatReport(rows));
  const left = blocking(rows, retire);
  if (retire) {
    console.log(
      left.length === 0
        ? `\nno value is sealed with ${retire} any more: it can be removed from the key lists`
        : `\n${left.reduce((n, r) => n + r.count, 0)} values still sealed with ${retire}: keep it`,
    );
  }
  return left.length === 0 ? 0 : 1;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e) => {
    console.error(e.message);
    process.exit(2);
  },
);
