// `pnpm load:k6 <smoke|load|stress> [--scenarios anon,user,firm] [--base-url URL] [--insecure]` (OP11)
// Runs perf/prod-vm.js with k6 and writes the k6 summary to build/load/<profile>-<timestamp>.json (build/ is git-ignored).
// Only the owner runs load and stress; the guard in perf/lib/guard.js still limits the target to a stack they control.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_BASE_URL = 'https://prod.taxfiller.localhost';
const PROFILES = ['smoke', 'load', 'stress'];
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Parses the command line; returns { profile, baseUrl, scenarios, insecure } or throws with a message to print. */
export function parseArgs(argv, env = {}) {
  const out = {
    profile: null,
    baseUrl: env.LOAD_BASE_URL || DEFAULT_BASE_URL,
    scenarios: env.LOAD_SCENARIOS || 'anon',
    insecure: false,
  };
  const rest = [...argv];
  while (rest.length) {
    const a = rest.shift();
    if (a === '--insecure') out.insecure = true;
    else if (a === '--scenarios' || a === '--base-url') {
      const v = rest.shift();
      if (!v || v.startsWith('--')) throw new Error(`${a} needs a value`);
      if (a === '--scenarios') out.scenarios = v;
      else out.baseUrl = v;
    } else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else if (out.profile) throw new Error(`unexpected argument ${a}`);
    else out.profile = a;
  }
  if (!out.profile) throw new Error(`usage: pnpm load:k6 <${PROFILES.join('|')}> [options]`);
  if (!PROFILES.includes(out.profile)) {
    throw new Error(`profile must be one of ${PROFILES.join(', ')} (got ${out.profile})`);
  }
  if (!/^https?:\/\//.test(out.baseUrl))
    throw new Error('base URL must start with http:// or https://');
  return out;
}

/** The k6 argument list and environment for parsed options; pure, so a test can check it. */
export function k6Command(opts, summaryPath, env = {}) {
  const args = ['run', '--summary-export', summaryPath];
  if (opts.insecure) args.push('--insecure-skip-tls-verify');
  for (const [k, v] of [
    ['LOAD_PROFILE', opts.profile],
    ['LOAD_BASE_URL', opts.baseUrl],
    ['LOAD_SCENARIOS', opts.scenarios],
  ]) {
    args.push('-e', `${k}=${v}`);
  }
  args.push(join(root, 'perf', 'prod-vm.js'));
  const ca = env.LOAD_CA_CERT || join(root, 'deploy', 'k8s', 'local-ca.crt');
  return { args, env: existsSync(ca) ? { SSL_CERT_FILE: ca } : {}, ca };
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2), process.env);
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  const dir = join(root, 'build', 'load');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const summary = join(dir, `${opts.profile}-${stamp}.json`);
  const cmd = k6Command(opts, summary, process.env);
  console.log(`k6 ${opts.profile} against ${opts.baseUrl}, scenarios ${opts.scenarios}`);
  const r = spawnSync('k6', cmd.args, {
    stdio: 'inherit',
    env: { ...process.env, ...cmd.env },
  });
  console.log(`summary: ${summary}`);
  process.exit(r.status ?? 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
