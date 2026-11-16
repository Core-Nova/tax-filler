// Pushes this repository to the local Gitea (https://git.taxfiller.localhost, inside the VM) so that
// Argo CD can deploy from it. There is no GitHub for this project; this is the only remote.
//   pnpm git:sync                push branch main
//   pnpm git:sync -- --current   also push the checked-out branch (as the same name)
//   pnpm git:sync -- --current-as-main   bootstrap: publish HEAD as Gitea main (fast-forward only),
//                                for a branch that is not merged into main yet but must be deployed
//   pnpm git:sync -- --dry-run   show what would be pushed
// Never forces. Credentials: deploy/platform/gitea/admin.env (git-ignored), or else the Secret
// gitea/gitea-admin read through the VM; they travel in the environment, not in the command line.
// TLS: verified against the local CA (deploy/k8s/local-ca.crt, git-ignored; looked up in the main
// checkout too when this is a worktree). Override with GITEA_URL and GITEA_CA.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL_ = process.env.GITEA_URL ?? 'https://git.taxfiller.localhost/taxfiller/tax-filler.git';
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');

function git(gitArgs, env = {}) {
  return spawnSync('git', gitArgs, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

function mainCheckout() {
  const common = git(['rev-parse', '--path-format=absolute', '--git-common-dir']).stdout.trim();
  return common ? path.dirname(common) : root;
}

function caFile() {
  const candidates = [
    process.env.GITEA_CA,
    path.join(root, 'deploy/k8s/local-ca.crt'),
    path.join(mainCheckout(), 'deploy/k8s/local-ca.crt'),
  ];
  const found = candidates.find((c) => c && existsSync(c));
  if (!found) throw new Error('local CA certificate not found; run pnpm k8s:up or set GITEA_CA');
  return found;
}

function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z_]+)=(.*)$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function credentials() {
  for (const dir of [root, mainCheckout()]) {
    const file = path.join(dir, 'deploy/platform/gitea/admin.env');
    if (existsSync(file)) return parseEnv(readFileSync(file, 'utf8'));
  }
  const cmd =
    'kubectl -n gitea get secret gitea-admin -o go-template=' +
    '\'{{range $k,$v := .data}}{{$k}}={{$v | base64decode}}{{"\\n"}}{{end}}\'';
  const r = spawnSync('wsl', ['-d', 'Ubuntu-24.04', '--', 'bash', '-c', cmd], { encoding: 'utf8' });
  if (r.status !== 0)
    throw new Error('no admin.env and the Secret gitea/gitea-admin is unreadable');
  return parseEnv(r.stdout);
}

function refspecs() {
  if (args.includes('--current-as-main')) return ['HEAD:refs/heads/main'];
  const specs = ['refs/heads/main:refs/heads/main'];
  const head = git(['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim();
  if (args.includes('--current') && head && head !== 'HEAD' && head !== 'main') {
    specs.push(`refs/heads/${head}:refs/heads/${head}`);
  }
  return specs;
}

function main() {
  const cred = credentials();
  const token = Buffer.from(`${cred.GITEA_ADMIN_USER}:${cred.GITEA_ADMIN_PASSWORD}`).toString(
    'base64',
  );
  const env = {
    GIT_CONFIG_COUNT: '4',
    GIT_CONFIG_KEY_0: 'http.sslBackend',
    GIT_CONFIG_VALUE_0: 'openssl',
    GIT_CONFIG_KEY_1: 'http.sslCAInfo',
    GIT_CONFIG_VALUE_1: caFile(),
    GIT_CONFIG_KEY_2: 'http.extraHeader',
    GIT_CONFIG_VALUE_2: `Authorization: Basic ${token}`,
    GIT_CONFIG_KEY_3: 'credential.helper',
    GIT_CONFIG_VALUE_3: '',
    GIT_TERMINAL_PROMPT: '0',
  };
  const specs = refspecs();
  const push = ['push', ...(dryRun ? ['--dry-run'] : []), URL_, ...specs];
  const r = git(push, env);
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr.split(token).join('***'));
  if (r.status !== 0) process.exit(r.status ?? 1);
  console.log(`synced ${specs.join(', ')} to ${URL_}`);
}

try {
  main();
} catch (e) {
  console.error(`git:sync: ${e.message}`);
  process.exit(1);
}
