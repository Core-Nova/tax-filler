// Starts and stops local infrastructure with Docker Engine inside the WSL 2 VM.
// On Linux or macOS it calls docker directly.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const distro = process.env.TAXFILLER_WSL_DISTRO ?? 'Ubuntu-24.04';

/** Windows path -> path inside the VM (C:\a\b -> /mnt/c/a/b). */
function vmPath(p) {
  if (!isWindows) return p;
  const m = /^([A-Za-z]):\\(.*)$/.exec(p);
  if (!m) throw new Error(`cannot map path ${p}`);
  return `/mnt/${m[1].toLowerCase()}/${m[2].replaceAll('\\', '/')}`;
}

function docker(args, { capture = false } = {}) {
  const cmd = isWindows ? 'wsl' : 'docker';
  const full = isWindows ? ['-d', distro, '--', 'docker', ...args] : args;
  const r = spawnSync(cmd, full, { stdio: capture ? 'pipe' : 'inherit', encoding: 'utf8' });
  if (r.error) throw r.error;
  return r;
}

function compose(args, opts) {
  const base = ['compose', '-f', vmPath(resolve(root, 'docker-compose.yml'))];
  const envFile = resolve(root, '.env.local');
  if (existsSync(envFile)) base.push('--env-file', vmPath(envFile));
  return docker([...base, ...args], opts);
}

const services = ['postgres', 'redis', 'nats', 's3', 'mailpit'];

function up() {
  const r = compose(['up', '-d', '--wait', ...services]);
  if (r.status !== 0) process.exit(r.status ?? 1);
  // one-shot job that creates the buckets
  const init = compose(['up', 's3-init']);
  process.exit(init.status ?? 1);
}

function test() {
  const checks = [
    [
      'postgres: six service databases',
      [
        'exec',
        '-T',
        'postgres',
        'psql',
        '-U',
        'postgres',
        '-tAc',
        "select count(*) from pg_database where datname in ('identity','filing','document','submission','audit','notification','admin')",
      ],
      (o) => o.trim() === '7',
    ],
    [
      'postgres: service role cannot open another database',
      [
        'exec',
        '-T',
        '-e',
        'PGPASSWORD=dev-service',
        'postgres',
        'psql',
        '-h',
        '127.0.0.1',
        '-U',
        'filing_svc',
        '-d',
        'identity',
        '-tAc',
        'select 1',
      ],
      (_o, r) => r.status !== 0,
    ],
    [
      'postgres: service role opens its own database',
      [
        'exec',
        '-T',
        '-e',
        'PGPASSWORD=dev-service',
        'postgres',
        'psql',
        '-h',
        '127.0.0.1',
        '-U',
        'filing_svc',
        '-d',
        'filing',
        '-tAc',
        'select 1',
      ],
      (o) => o.trim() === '1',
    ],
    [
      'redis: ping with password',
      ['exec', '-T', 'redis', 'redis-cli', '-a', 'dev-redis', '--no-auth-warning', 'ping'],
      (o) => o.trim() === 'PONG',
    ],
    [
      'redis: refuses without password',
      ['exec', '-T', 'redis', 'redis-cli', 'ping'],
      (o) => /NOAUTH/.test(o),
    ],
    [
      'nats: JetStream enabled',
      ['exec', '-T', 'nats', 'wget', '-qO-', 'http://127.0.0.1:8222/jsz'],
      (o) => /"config"/.test(o),
    ],
    [
      's3: buckets exist',
      ['exec', '-T', 's3', 'sh', '-c', 'echo s3.bucket.list | weed shell 2>&1'],
      (o) => /documents/.test(o) && /returns/.test(o),
    ],
    [
      's3: refuses anonymous access',
      ['exec', '-T', 's3', 'wget', '-qO-', 'http://127.0.0.1:8333/documents'],
      (_o, r) => r.status !== 0,
    ],
    ['mailpit: ready', ['exec', '-T', 'mailpit', '/mailpit', 'readyz'], (_o, r) => r.status === 0],
  ];
  let failed = 0;
  for (const [name, args, ok] of checks) {
    const r = compose(args, { capture: true });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    const pass = ok(out, r);
    if (!pass) failed += 1;
    console.log(
      `${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `\n      ${out.trim().split('\n').slice(-2).join(' | ')}`}`,
    );
  }
  console.log(
    failed === 0
      ? `\nall ${checks.length} infrastructure checks passed`
      : `\n${failed} check(s) failed`,
  );
  process.exit(failed === 0 ? 0 : 1);
}

const action = process.argv[2];
switch (action) {
  case 'up':
    up();
    break;
  case 'down':
    process.exit(compose(['down']).status ?? 1);
    break;
  case 'reset':
    process.exit(compose(['down', '-v']).status ?? 1);
    break;
  case 'gateway-up': // Kong (profile gateway); the config names bff:8080 and identity:8081 on the host
    process.exit(compose(['--profile', 'gateway', 'up', '-d', '--wait', 'kong']).status ?? 1);
    break;
  case 'status':
    process.exit(compose(['ps']).status ?? 1);
    break;
  case 'test':
    test();
    break;
  default:
    console.error('usage: node scripts/infra.mjs up|down|reset|status|test|gateway-up');
    process.exit(2);
}
