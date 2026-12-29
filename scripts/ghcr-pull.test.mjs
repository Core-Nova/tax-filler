// S14: offline checks of the image pull Secret and the ghcr.io cache (no cluster, no Docker, no GitHub): the scripts run
// with fake kubectl, docker, sudo, curl and systemctl. The token below is made up.
//   node --test scripts/ghcr-pull.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { KUBECTL, LOGGED, SUDO, fakeHost, posix, runFaked, skipBash } from './lib/fake-bin.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = 'made_up_token_0001';
const B64 = Buffer.from(`robot:${TOKEN}`).toString('base64');
const PULL = 'vm-k8s-ghcr-pull-secret.sh';
const PROXY = 'vm-ghcr-proxy.sh';

// Git Bash cannot set the mode of a new folder in the Windows temp folder, so the fake makes it without one
const SUDO_MKDIR = SUDO.replace(
  'exec "$@"',
  () => 'if [ "$1 $2" = "install -d" ]; then exec mkdir -p "${@: -1}"; fi\nexec "$@"',
);

function host(envText = `# comment\nGHCR_USER=robot\nGHCR_PULL_TOKEN="${TOKEN}"\r\n`) {
  const h = fakeHost({
    kubectl: KUBECTL,
    docker: LOGGED,
    curl: LOGGED,
    systemctl: LOGGED,
    sudo: SUDO_MKDIR,
  });
  const env = {
    GHCR_ENV_FILE: h.write('pull.env', envText),
    K3S_REGISTRIES: posix(path.join(h.dir, 'registries.yaml')),
    GHCR_PROXY_CONF_DIR: posix(path.join(h.dir, 'conf')),
  };
  return { ...h, run: (script, ...args) => runFaked(h, script, args, env) };
}

const restarts = (h) =>
  h
    .log()
    .split('\n')
    .filter((l) => l === 'systemctl restart k3s').length;
const ignored = (file) =>
  spawnSync('git', ['check-ignore', '-q', file], { cwd: root }).status === 0;

function assertNoToken(...texts) {
  for (const text of texts) {
    assert.ok(!text.includes(TOKEN), 'the token was printed or passed as an argument');
    assert.ok(!text.includes(B64), 'the encoded token was printed or passed as an argument');
  }
}

test(
  'the Secret holds the ghcr.io login and the token is never an argument',
  { skip: skipBash },
  () => {
    for (const env of ['dev', 'staging', 'prod']) {
      const h = host();
      const { status, output } = h.run(PULL, env);
      assert.equal(status, 0, output);
      assert.deepEqual(JSON.parse(h.read('file-.dockerconfigjson')), {
        auths: { 'ghcr.io': { auth: B64 } },
      });
      assert.match(
        h.log(),
        new RegExp(
          `-n taxfiller-${env} create secret generic ghcr-pull --type=kubernetes.io/dockerconfigjson`,
        ),
      );
      assert.match(h.log(), /kubectl apply --server-side/);
      assertNoToken(h.log(), output);
    }
  },
);

test(
  'the pull script refuses a wrong environment and an unusable env file',
  { skip: skipBash },
  () => {
    for (const args of [[], ['local-vm'], ['prod-data']])
      assert.equal(host().run(PULL, ...args).status, 2);
    for (const [text, message] of [
      ['GHCR_USER=robot\nGHCR_PULL_TOKEN=\n', /GHCR_PULL_TOKEN is empty/],
      [`GHCR_PULL_TOKEN=${TOKEN}\n`, /GHCR_USER is empty/],
      ['GHCR_USER=robot\nGHCR_PULL_TOKEN=a"b\n', /does not have the expected form/],
      [`GHCR_USER=robot\nGHCR_PULL_TOKEN=github_pat_${TOKEN}\n`, /fine-grained/],
    ]) {
      const h = host(text);
      const { status, output } = h.run(PULL, 'dev');
      assert.equal(status, 1, output);
      assert.match(output, message);
      assert.equal(h.log(), '', 'kubectl was called');
      assertNoToken(output);
    }
  },
);

test('the pull script stops when the namespace does not exist', { skip: skipBash }, () => {
  const h = host();
  const { status, output } = runFaked(h, PULL, ['dev'], {
    GHCR_ENV_FILE: posix(path.join(h.dir, 'pull.env')),
    FAKE_MISSING: 'get namespace',
  });
  assert.equal(status, 1);
  assert.match(output, /namespace taxfiller-dev does not exist/);
  assert.doesNotMatch(h.log(), /create secret/);
});

test(
  'the cache is a second registry on the loopback address, credentials only in its file',
  { skip: skipBash },
  () => {
    const h = host();
    const { status, output } = h.run(PROXY, 'up');
    assert.equal(status, 0, output);
    const run = h
      .log()
      .split('\n')
      .find((l) => l.startsWith('docker run'));
    assert.match(run, /-p 127\.0\.0\.1:5001:5000 /);
    assert.match(run, /registry:3\.1\.5@sha256:[0-9a-f]{64}$/);
    assert.doesNotMatch(h.log(), /taxfiller-registry|systemctl/);
    assertNoToken(h.log(), output);
    const config = parse(h.read('conf/config.yml'));
    assert.deepEqual(config.proxy, {
      remoteurl: 'https://ghcr.io',
      username: 'robot',
      password: TOKEN,
      ttl: '336h',
    });
    assert.match(config.http.secret, /^[0-9a-f]{64}$/);
  },
);

test(
  'the k3s mirror is opt-in, keeps the local registry and restarts k3s only on a change',
  { skip: skipBash },
  () => {
    const h = host();
    assert.equal(h.run(PROXY, 'mirror-on').status, 0);
    assert.equal(h.run(PROXY, 'mirror-on').status, 0);
    assert.equal(restarts(h), 1);
    assert.deepEqual(parse(h.read('registries.yaml')).mirrors, {
      'localhost:5000': { endpoint: ['http://localhost:5000'] },
      'ghcr.io': { endpoint: ['http://localhost:5001'] },
    });
    assert.match(h.run(PROXY, 'down').output, /mirror-off first/);
    assert.equal(h.run(PROXY, 'mirror-off').status, 0);
    assert.equal(restarts(h), 2);
    assert.deepEqual(Object.keys(parse(h.read('registries.yaml')).mirrors), ['localhost:5000']);
    assert.equal(h.run(PROXY, 'down').status, 0);
  },
);

test('the k3s installer takes registries.yaml from the shared file, so a re-run keeps the mirror', () => {
  const install = readFileSync(path.join(root, 'scripts/vm-k8s-install.sh'), 'utf8');
  assert.match(install, /scripts\/lib\/k3s-registries\.sh/);
  assert.match(install, /has_ghcr_mirror \/etc\/rancher\/k3s\/registries\.yaml/);
  assert.doesNotMatch(install, /^mirrors:/m);
});

test('filled-in env files are ignored by git, the examples are not and hold no value', () => {
  for (const file of [
    'deploy/platform/ghcr/ghcr-pull.env',
    'deploy/platform/actions-runner/arc-app.env',
    'deploy/argocd/notifications/notifications.env',
  ]) {
    assert.ok(ignored(file), `${file} is not ignored`);
    assert.ok(!ignored(`${file}.example`), `${file}.example is ignored`);
    const text = readFileSync(path.join(root, `${file}.example`), 'utf8');
    for (const line of text.split(/\r?\n/).filter((l) => l && !l.startsWith('#')))
      assert.match(line, /^[A-Z_]+=$/, `${file}.example holds a value`);
  }
});
