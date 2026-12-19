import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  compareBaseline,
  countFindings,
  isExcluded,
  notInstalled,
  readBaseline,
  runLint,
  trackedFiles,
} from './lib/file-lint.mjs';
import {
  copiesFlags,
  dependsOn,
  fileOf as dockerFileOf,
  flagsCopyProblems,
  isDockerfile,
  projectEdges,
} from './lint-docker.mjs';
import { isManifest, isYaml, kubeFileOf, yamlFileOf } from './lint-k8s.mjs';
import { fileOf as mdFileOf, isMarkdown } from './lint-md.mjs';
import { fileOf as wfFileOf, isWorkflow } from './lint-workflows.mjs';

function quiet() {
  const lines = [];
  return { lines, error: (m) => lines.push(m), log: (m) => lines.push(m) };
}

test('canned hadolint output is counted per Dockerfile', () => {
  const out = [
    'services/a/Dockerfile:3 DL3006 warning: Always tag the version of an image explicitly',
    'services/a/Dockerfile:9 DL4006 warning: Set the SHELL option -o pipefail',
    'apps/b/Dockerfile:1 DL3007 warning: Using latest',
    'hadolint:services/c/Dockerfile:5: DL4006 warning: Set the SHELL option',
    "hadolint:templates/d/Dockerfile:34:8: unexpected '_' expecting a variable",
    '',
  ].join('\n');
  assert.deepEqual(countFindings(out, dockerFileOf), {
    'services/a/Dockerfile': 2,
    'apps/b/Dockerfile': 1,
    'services/c/Dockerfile': 1,
    'templates/d/Dockerfile': 1,
  });
});

test('canned yamllint, kube-linter, actionlint and markdownlint lines are parsed', () => {
  assert.deepEqual(
    countFindings(
      'deploy/k8s/base/a.yaml:4:1: [warning] too many blank lines (2 > 1) (empty-lines)\n',
      yamlFileOf,
    ),
    { 'deploy/k8s/base/a.yaml': 1 },
  );
  const kube =
    'deploy/k8s/base/apps/x.yaml: (object: taxfiller/x apps/v1, Kind=Deployment) container "x" does not have a read-only root file system (check: no-read-only-root-fs, remediation: Set it.)';
  assert.deepEqual(countFindings(`${kube}\nKubeLinter 0.7.2\n`, kubeFileOf), {
    'deploy/k8s/base/apps/x.yaml': 1,
  });
  assert.deepEqual(
    countFindings(
      '.github/workflows/ci.yml:10:7: property "x" is not defined [expression]\n',
      wfFileOf,
    ),
    { '.github/workflows/ci.yml': 1 },
  );
  assert.deepEqual(
    countFindings(
      'docs/a.md:3:1 MD022/blanks-around-headings Headings\nSummary: 1 error(s)\n',
      mdFileOf,
    ),
    { 'docs/a.md': 1 },
  );
});

test('the baseline allows known findings, fails on new ones and on stale entries', () => {
  assert.deepEqual(compareBaseline({ 'a.md': 2 }, { 'a.md': 2 }), []);
  assert.match(compareBaseline({ 'a.md': 3 }, { 'a.md': 2 })[0], /a\.md: 3 finding.*allows 2/);
  assert.match(compareBaseline({ 'b.md': 1 }, {})[0], /b\.md: 1 finding.*allows 0/);
  assert.match(compareBaseline({ 'a.md': 1 }, { 'a.md': 2 })[0], /--update/);
  assert.match(compareBaseline({}, { 'gone.md': 1 })[0], /gone\.md: 0 finding/);
});

test('an absent baseline file means no known findings', () => {
  assert.deepEqual(readBaseline('does-not-exist'), {});
});

test('a missing tool exits non-zero with the install message, without running anything', () => {
  const io = quiet();
  let ran = false;
  const code = runLint(
    {
      name: 'docker',
      tool: 'hadolint',
      toolPresent: () => false,
      files: () => ['x'],
      command: () => 'x',
      fileOf: dockerFileOf,
      runner: () => ((ran = true), ''),
    },
    [],
    io,
  );
  assert.equal(code, 2);
  assert.equal(ran, false);
  assert.match(
    io.lines[0],
    /tool not installed: hadolint \(run pnpm vm vm-lint-tools-install\.sh\)/,
  );
  assert.equal(notInstalled('x'), 'tool not installed: x (run pnpm vm vm-lint-tools-install.sh)');
});

test('a tool that prints an error instead of findings fails', () => {
  const io = quiet();
  const code = runLint(
    {
      name: 'docker',
      tool: 't',
      toolPresent: () => true,
      files: () => [],
      command: () => '',
      fileOf: () => null,
      failOn: /^Error: /m,
      runner: () => 'Error: cannot parse\n',
    },
    [],
    io,
  );
  assert.equal(code, 1);
});

test('a run with the findings of the baseline passes; with one more it fails', () => {
  const base = {
    name: 'test-without-baseline', // no baseline file: the real baselines must not leak into this test
    tool: 't',
    toolPresent: () => true,
    files: () => ['Dockerfile'],
    command: () => '',
    fileOf: dockerFileOf,
  };
  const none = runLint({ ...base, runner: () => '' }, [], quiet());
  assert.equal(none, 0);
  const one = runLint({ ...base, runner: () => 'Dockerfile:1 DL3006 warning: x\n' }, [], quiet());
  assert.equal(one, 1);
});

test('environment files are excluded from every linter', () => {
  for (const f of ['deploy/k8s/overlays/prod/secrets.env', '.env', '.env.local', 'dev-admins.env'])
    assert.equal(isExcluded(f), true, f);
  for (const f of ['deploy/k8s/overlays/prod/secrets.env.example', 'README.md'])
    assert.equal(isExcluded(f), false, f);
  const all = trackedFiles(() => true);
  assert.deepEqual(all.filter(isExcluded), []);
});

test('file selection: Dockerfiles, workflows, YAML trees, manifests and markdown', () => {
  assert.equal(isDockerfile('services/a/Dockerfile'), true);
  assert.equal(isDockerfile('Dockerfile.dev'), true);
  assert.equal(isDockerfile('docs/Dockerfile.md'), false);
  assert.equal(isWorkflow('.github/workflows/ci.yml'), true);
  assert.equal(isWorkflow('.github/dependabot.yml'), false);
  assert.equal(isYaml('deploy/k8s/base/a.yaml'), true);
  assert.equal(isYaml('services/tax-engine/rulepacks/x.yaml'), false);
  assert.equal(isManifest('deploy/k8s/base/apps/a.yaml'), true);
  assert.equal(isManifest('deploy/k8s/base/kustomization.yaml'), false);
  assert.equal(isMarkdown('docs/a.md'), true);
});

test('the real repository has files for every linter', () => {
  assert.ok(trackedFiles(isDockerfile).length > 10);
  assert.ok(trackedFiles(isWorkflow).length >= 1);
  assert.ok(trackedFiles(isMarkdown).length > 50);
  assert.ok(trackedFiles(isManifest).length > 5);
});

test('a service that reaches libs/flags, directly or through a lib, must copy flags/ into its image build', () => {
  const edges = new Map([
    ['services:a', projectEdges('implementation(project(":libs:web"))')],
    ['libs:web', projectEdges('api(project(":libs:flags"))\napi(project( ":libs:security" ))')],
    ['services:b', projectEdges('implementation(project(":libs:security"))')],
  ]);
  assert.deepEqual(edges.get('libs:web'), ['libs:flags', 'libs:security']);
  assert.equal(dependsOn(edges, 'services:a', 'libs:flags'), true);
  assert.equal(dependsOn(edges, 'services:b', 'libs:flags'), false);
  assert.equal(copiesFlags('COPY libs ./libs\nCOPY flags ./flags\n'), true);
  assert.equal(copiesFlags('COPY libs ./libs\nCOPY flagship ./x\n'), false);
  assert.equal(copiesFlags('COPY libs ./libs\n# COPY flags ./flags\n'), false);
});

test('every Dockerfile of the real repository copies flags/ when its service needs the registry', () => {
  assert.deepEqual(flagsCopyProblems(), []);
});

test('markdownlint runs as the pinned container, the same one the install script pulls (CE08)', async () => {
  const { MARKDOWNLINT_IMAGE, command, imagePresent } = await import('./lint-md.mjs');
  assert.match(MARKDOWNLINT_IMAGE, /@sha256:[0-9a-f]{64}$/);
  const script = readFileSync(new URL('./vm-lint-tools-install.sh', import.meta.url), 'utf8');
  assert.ok(script.includes(`MARKDOWNLINT_IMAGE=${MARKDOWNLINT_IMAGE}`));
  const line = command(['docs/a b.md']);
  assert.match(line, /docker run --rm -v "\$PWD":\/workdir:ro .*--no-globs 'docs\/a b\.md'$/);
  assert.equal(
    imagePresent(() => 'present\n'),
    true,
  );
  assert.equal(
    imagePresent(() => ''),
    false,
  );
});
