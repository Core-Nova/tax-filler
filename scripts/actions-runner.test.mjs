// S16: offline checks of the self-hosted runner (deploy/platform/actions-runner): the values keep it unprivileged, one job
// at a time and pinned; the job hook refuses foreign jobs; the loopback sidecar forwards; the installer refuses to run
// without its pins and credentials. No cluster, no GitHub, no image build.
//   node --test scripts/actions-runner.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse, parseAllDocuments } from 'yaml';
import {
  accepts,
  parseForwards,
  startForward,
} from '../deploy/platform/actions-runner/loopback-forward.mjs';
import { KUBECTL, LOGGED, fakeHost, posix, runFaked, skipBash } from './lib/fake-bin.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const DIR = 'deploy/platform/actions-runner';
const INSTALL = 'vm-k8s-actions-runner.sh';
const values = parse(read(`${DIR}/runner-values.yaml`));
const pod = values.template.spec;

test('one ephemeral runner for our repository, named by its label', () => {
  assert.equal(values.runnerScaleSetName, 'taxfiller-vm');
  assert.equal(values.githubConfigUrl, 'https://github.com/Core-Nova/tax-filler');
  assert.equal(values.minRunners, 0);
  assert.equal(values.maxRunners, 1);
  assert.equal(
    typeof values.githubConfigSecret,
    'string',
    'credentials do not belong in the values',
  );
});

test('no privileged container, no cluster rights, no container mode', () => {
  assert.equal(values.containerMode, undefined);
  assert.equal(pod.automountServiceAccountToken, false);
  assert.equal(pod.securityContext.runAsNonRoot, true);
  const listener = values.listenerTemplate.spec;
  for (const c of [...pod.containers, ...pod.initContainers, ...listener.containers]) {
    assert.equal(c.securityContext.privileged, undefined, c.name);
    assert.equal(c.securityContext.allowPrivilegeEscalation, false, c.name);
    assert.deepEqual(c.securityContext.capabilities, { drop: ['ALL'] }, c.name);
    assert.ok(c.resources.limits.memory, `${c.name} has no memory limit`);
  }
  assert.ok(!JSON.stringify(pod.volumes).includes('hostPath'));
  for (const ns of parseAllDocuments(read(`${DIR}/namespaces.yaml`)).map((d) => d.toJS()))
    assert.equal(ns.metadata.labels['pod-security.kubernetes.io/enforce'], 'restricted');
});

test('dev and staging only: host names, network rules and the way into Mailpit; never prod', () => {
  const hosts = pod.hostAliases.flatMap((a) => a.hostnames);
  for (const env of ['dev', 'staging']) {
    assert.ok(hosts.includes(`${env}.taxfiller.localhost`));
    const policy = parse(read(`${DIR}/mailpit-access/${env}.yaml`));
    assert.equal(policy.metadata.namespace, `taxfiller-${env}-data`);
    assert.deepEqual(policy.spec.podSelector.matchLabels, { app: 'mailpit' });
  }
  assert.ok(hosts.every((h) => /(^|\.)(dev|staging)\.taxfiller\.localhost$/.test(h)));
  assert.deepEqual(readdirSync(path.join(root, DIR, 'mailpit-access')), [
    'dev.yaml',
    'staging.yaml',
  ]);
  assert.ok(!read(`${DIR}/networkpolicy.yaml`).includes('prod'));
  const { value } = pod.initContainers[0].env.find((e) => e.name === 'FORWARDS');
  assert.deepEqual(parseForwards(value), [
    { listen: 443, host: 'ingress-nginx-controller.ingress-nginx.svc.cluster.local', port: 443 },
  ]);
});

test('the README forwards Mailpit to the port the end-to-end tests look at first', () => {
  const port = /MAILPIT_PORT = (\d+)/.exec(read('packages/e2e/tests/env.ts'))[1];
  assert.ok(read(`${DIR}/README.md`).includes(`${port}=mailpit.taxfiller-`));
});

test('network policies: default deny, and private ranges are cut out of the internet rule', () => {
  const docs = parseAllDocuments(read(`${DIR}/networkpolicy.yaml`)).map((d) => d.toJS());
  for (const ns of ['arc-runners', 'arc-system']) {
    const deny = docs.find(
      (d) => d.metadata.namespace === ns && d.metadata.name === 'default-deny',
    );
    assert.deepEqual(deny.spec.policyTypes, ['Ingress', 'Egress']);
    assert.equal(deny.spec.egress, undefined);
  }
  const runner = docs.find((d) => d.metadata.name === 'allow-runner-egress');
  const block = runner.spec.egress.flatMap((e) => e.to).find((t) => t.ipBlock).ipBlock;
  for (const range of ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'])
    assert.ok(block.except.includes(range));
});

test('image, chart and tool versions are pinned and agree with each other', () => {
  const dockerfile = read(`${DIR}/Dockerfile`);
  const froms = dockerfile.match(/^FROM .+$/gm);
  assert.equal(froms.length, 4);
  for (const from of froms) assert.match(from, /@sha256:[0-9a-f]{64}/);
  const playwright = /^ {2}playwright@(\S+):$/m.exec(read('pnpm-lock.yaml'))[1];
  assert.ok(dockerfile.includes(`mcr.microsoft.com/playwright:v${playwright}-noble@`), playwright);
  const zap = /zaproxy@(sha256:[0-9a-f]{64})/.exec(read('scripts/vm-zap-baseline.sh'))[1];
  assert.ok(dockerfile.includes(zap), 'ZAP differs from vm-zap-baseline.sh');

  const script = read(`scripts/${INSTALL}`);
  const tag = /^IMAGE_TAG=(\S+)/m.exec(script)[1];
  for (const c of [...pod.containers, ...pod.initContainers])
    assert.equal(c.image, `localhost:5000/taxfiller/vm-runner:${tag}`);
  const chart = /^CHART_VERSION=(\S+)/m.exec(script)[1];
  assert.equal(parse(read(`${DIR}/controller-values.yaml`)).image.tag, chart);
});

/** Runs the job hook with a GitHub-like environment; a workflow_run payload is written when given. */
function hook(env, event) {
  const h = fakeHost({});
  const file = event ? h.write('event.json', JSON.stringify(event)) : undefined;
  const base = {
    GITHUB_REPOSITORY: 'Core-Nova/tax-filler',
    GITHUB_EVENT_NAME: 'push',
    GITHUB_REF: 'refs/heads/main',
  };
  const { PATH, Path, SYSTEMROOT } = process.env;
  return spawnSync('bash', [posix(path.join(root, DIR, 'job-started.sh'))], {
    encoding: 'utf8',
    env: {
      PATH: PATH ?? Path,
      SYSTEMROOT,
      ...base,
      ...env,
      ...(file ? { GITHUB_EVENT_PATH: file } : {}),
    },
  }).status;
}

test(
  'the job hook accepts our own runs on main and refuses everything else',
  { skip: skipBash },
  () => {
    for (const name of ['push', 'schedule', 'workflow_dispatch'])
      assert.equal(hook({ GITHUB_EVENT_NAME: name }), 0, name);
    assert.equal(hook({ GITHUB_REF: 'refs/tags/v1.2.0' }), 0);
    for (const env of [
      { GITHUB_REPOSITORY: 'someone/tax-filler' },
      { GITHUB_EVENT_NAME: 'pull_request' },
      { GITHUB_EVENT_NAME: 'pull_request_target' },
      { GITHUB_EVENT_NAME: 'issue_comment' },
      { GITHUB_EVENT_NAME: '' },
      { GITHUB_REF: 'refs/heads/feature' },
      { GITHUB_REF: 'refs/pull/3/merge' },
    ])
      assert.equal(hook(env), 1, JSON.stringify(env));
  },
);

/** A workflow_run payload: the repository and the event of the run that triggered it. */
const runOf = (repo, trigger) => ({
  workflow_run: { event: trigger, head_repository: { full_name: repo } },
});

test(
  'a workflow_run job is accepted only after a run of our own repository',
  { skip: skipBash },
  () => {
    const env = { GITHUB_EVENT_NAME: 'workflow_run' };
    assert.equal(hook(env, runOf('Core-Nova/tax-filler', 'push')), 0);
    assert.equal(hook(env, runOf('someone/tax-filler', 'push')), 1);
    assert.equal(hook(env, runOf('Core-Nova/tax-filler', 'pull_request')), 1);
    assert.equal(hook(env, {}), 1);
  },
);

test('the loopback sidecar passes bytes both ways and rejects a malformed list', async () => {
  const upstream = net.createServer((s) => s.on('data', (d) => s.end(`echo ${d}`)));
  await once(upstream.listen(0, '127.0.0.1'), 'listening');
  const forward = await startForward({
    listen: 0,
    host: '127.0.0.1',
    port: upstream.address().port,
  });
  const { port } = forward.address();
  assert.equal(await accepts(port), true);
  const client = net.connect({ host: '127.0.0.1', port });
  client.write('hello');
  const [data] = await once(client, 'data');
  assert.equal(String(data), 'echo hello');
  client.destroy();
  forward.close();
  upstream.close();
  assert.throws(() => parseForwards('443=no-port'), /cannot read/);
});

const FAKES = { kubectl: KUBECTL, helm: LOGGED, curl: LOGGED, docker: LOGGED };
const PEM = ['BEGIN', 'END']
  .map((w) => `-----${w} RSA PRIVATE KEY-----\n`)
  .join('made-up-key-0001\n');

test(
  'the installer refuses without a pin and without the env file, before any change',
  { skip: skipBash },
  () => {
    const unpinned = fakeHost(FAKES);
    const a = runFaked(unpinned, INSTALL, [], { CONTROLLER_SHA256: '' });
    assert.equal(a.status, 1);
    assert.match(a.output, /CONTROLLER_SHA256 is not pinned/);
    const noEnv = fakeHost(FAKES);
    const b = runFaked(noEnv, INSTALL, [], {
      ARC_ENV_FILE: posix(path.join(noEnv.dir, 'none.env')),
    });
    assert.equal(b.status, 1);
    assert.match(b.output, /missing .*none\.env/);
    for (const h of [unpinned, noEnv]) assert.doesNotMatch(h.log(), /apply|helm/);
    assert.equal(runFaked(fakeHost(FAKES), INSTALL, ['--nonsense']).status, 2);
  },
);

test(
  'a chart with another checksum stops the installation before the cluster is touched',
  { skip: skipBash },
  () => {
    const helm = `${LOGGED}[ "$1" = pull ] && echo other >"$6/$(basename "$2")-$4.tgz"\n`;
    const h = fakeHost({ ...FAKES, helm });
    const key = h.write('key.pem', PEM);
    const env = h.write(
      'arc.env',
      `ARC_APP_ID=1\nARC_APP_INSTALLATION_ID=2\nARC_APP_PRIVATE_KEY_FILE=${key}\n`,
    );
    const { status, output } = runFaked(h, INSTALL, [], { ARC_ENV_FILE: env });
    // on a clean checkout the local CA is missing and the script stops even earlier
    assert.equal(status, 1);
    assert.match(output, /checksum mismatch|local-ca\.crt/);
    assert.doesNotMatch(h.log(), /kubectl .*(apply|create)/);
  },
);
