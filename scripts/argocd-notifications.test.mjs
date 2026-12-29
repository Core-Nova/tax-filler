// S21: offline checks of the GitHub commit statuses from Argo CD (deploy/argocd/notifications): off by default, triggers and
// templates fit together, same version as the installed Argo CD, and the installer keeps the key out of arguments.
//   node --test scripts/argocd-notifications.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse, parseAllDocuments } from 'yaml';
import { KUBECTL, fakeHost, runFaked, skipBash } from './lib/fake-bin.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const DIR = 'deploy/argocd/notifications';
const SCRIPT = 'vm-k8s-argocd-notifications.sh';
const config = parse(read(`${DIR}/config.yaml`)).data;
const { metadata } = parse(read('deploy/argocd/apps/applicationset.yaml')).spec.template;
const subscribed = Object.keys(metadata.annotations).map(
  (key) => /^notifications\.argoproj\.io\/subscribe\.([a-z-]+)\.github$/.exec(key)[1],
);

test('every subscription has a trigger, every trigger a template', () => {
  assert.deepEqual(subscribed.sort(), ['on-sync-failed', 'on-sync-succeeded']);
  for (const name of subscribed)
    for (const { send, oncePer, when } of parse(config[`trigger.${name}`])) {
      assert.ok(oncePer && when);
      for (const template of send) assert.ok(config[`template.${template}`], template);
    }
});

test('the Applications are named as the label environment-tests.yml waits for needs it', () => {
  assert.equal(metadata.name, 'taxfiller-{{.env}}-{{.tier}}');
});

test('a status names the GitHub repository, the synced commit and the Application', () => {
  const context = parse(config.context);
  assert.equal(context.repoUrl, 'https://github.com/Core-Nova/tax-filler.git');
  for (const [name, state] of [
    ['deployed', 'success'],
    ['sync-failed', 'failure'],
  ]) {
    const { github } = parse(config[`template.${name}`]);
    assert.equal(github.repoURLPath, '{{.context.repoUrl}}');
    assert.equal(github.revisionPath, '{{.app.status.operationState.syncResult.revision}}');
    assert.equal(github.status.state, state);
    assert.equal(github.status.label, 'argocd/{{.app.metadata.name}}');
  }
});

test('off by default: the default installation has no controller', () => {
  const install = parse(read('deploy/argocd/install/kustomization.yaml'));
  assert.ok(!install.resources.some((r) => r.includes('notifications')));
  assert.ok(
    install.patches.some(
      (p) => p.target.kind === 'Deployment' && p.target.name === 'argocd-notifications-controller',
    ),
  );
});

test('the copied controller has the version of the installed Argo CD', () => {
  const version = /argo-cd\/(v[\d.]+)\//.exec(read('deploy/argocd/install/kustomization.yaml'))[1];
  const text = read(`${DIR}/controller.yaml`);
  assert.ok(text.includes(`quay.io/argoproj/argocd:${version}\n`));
  assert.ok(text.includes(`argo-cd/${version}/manifests`));
  const kinds = parseAllDocuments(text).map((d) => d.toJS().kind);
  assert.deepEqual(kinds, [
    'ServiceAccount',
    'Role',
    'RoleBinding',
    'Service',
    'Deployment',
    'NetworkPolicy',
  ]);
});

test('no credential in git: the service reads all three values from the Secret', () => {
  assert.deepEqual(parse(config['service.github']), {
    appID: '$github-appID',
    installationID: '$github-installationID',
    privateKey: '$github-privateKey',
  });
});

const envText = (keyFile) =>
  `GITHUB_APP_ID=101\nGITHUB_APP_INSTALLATION_ID=202\nGITHUB_APP_PRIVATE_KEY_FILE=${keyFile}\n`;

test('the installer fills the Secret from files and applies the folder', { skip: skipBash }, () => {
  const h = fakeHost({ kubectl: KUBECTL });
  const pem = ['BEGIN', 'END']
    .map((w) => `-----${w} RSA PRIVATE KEY-----\n`)
    .join('made-up-key-0002\n');
  const key = h.write('key.pem', pem);
  // '^/' in the script asks for an absolute path of the Linux host; Git Bash wants /c/... instead of C:/...
  const unix = key.replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
  const ok = runFaked(h, SCRIPT, [], { NOTIFICATIONS_ENV_FILE: h.write('ok.env', envText(unix)) });
  assert.equal(ok.status, 0, ok.output);
  assert.equal(h.read('file-github-appID'), '101');
  assert.equal(h.read('file-github-installationID'), '202');
  assert.equal(h.read('file-github-privateKey'), pem);
  assert.match(h.log(), /kubectl apply -k .*deploy\/argocd\/notifications/);
  assert.ok(!(h.log() + ok.output).includes('made-up-key'));

  const inside = `${path.join(root, 'package.json').replaceAll('\\', '/')}`.replace(
    /^([A-Za-z]):/,
    (_, d) => `/${d.toLowerCase()}`,
  );
  const refused = fakeHost({ kubectl: KUBECTL });
  const bad = runFaked(refused, SCRIPT, [], {
    NOTIFICATIONS_ENV_FILE: refused.write('bad.env', envText(inside)),
  });
  assert.equal(bad.status, 1);
  assert.match(bad.output, /inside the repository/);
  assert.equal(refused.log(), '');
});
