// Y05: the workflows run unchanged on the Gitea runner (deploy/ci-runner/README.md, "Workflow compatibility").
// Offline guard: it cannot run a workflow, but it fails when a workflow starts to use something the runner is not
// known to handle (a new action, a new github.* context, a runner label, job-level services), so the gap is decided
// on purpose and written down instead of found in a failed run.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORKFLOWS = join(root, '.github', 'workflows');
const RUNNER = join(root, 'deploy', 'ci-runner');

/** Actions the runner is known to run (fetched from github.com), with the behaviour that differs on Gitea. */
const ACTIONS = new Set([
  'actions/checkout',
  'actions/setup-node',
  'actions/setup-java',
  'actions/upload-artifact', // v4 needs GitHub's artifact service: fails on Gitea, only used with `if: failure()`
  'pnpm/action-setup',
  'astral-sh/setup-uv',
  'gradle/actions/setup-gradle',
]);
/** github.* contexts Gitea fills in. */
const CONTEXTS = new Set([
  'workflow',
  'ref',
  'base_ref',
  'workspace',
  'event.before',
  'event_name',
]);
const LABELS = readFileSync(join(RUNNER, 'config.yaml.tpl'), 'utf8')
  .split('\n')
  .map((line) => /^\s+- '([^:]+):docker:\/\//.exec(line)?.[1])
  .filter(Boolean);

/**
 * S06: a workflow that only makes sense on GitHub (GHCR, pull requests). Every job without `needs` must test the server, so
 * on Gitea the whole workflow is skipped and may use what the runner does not know.
 */
const SERVER_TEST = "github.server_url == 'https://github.com'";
function isGitHubOnly(doc) {
  const first = Object.values(doc.jobs).filter((job) => !job.needs);
  return first.length > 0 && first.every((job) => String(job.if ?? '').includes(SERVER_TEST));
}

function workflows() {
  return allWorkflows().filter((w) => !isGitHubOnly(w.doc));
}

function allWorkflows() {
  return readdirSync(WORKFLOWS)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => ({ file: f, text: readFileSync(join(WORKFLOWS, f), 'utf8') }))
    .map((w) => ({ ...w, doc: parse(w.text) }));
}

test('the workflows that run on both servers stay in the check', () => {
  const shared = workflows().map((w) => w.file);
  for (const file of ['ci.yml', 'security-nightly.yml']) assert.ok(shared.includes(file), file);
});

test('every action a workflow uses is on the known list', () => {
  for (const { file, text } of workflows()) {
    for (const m of text.matchAll(/^\s*-?\s*uses:\s*([^@\s]+)@/gm)) {
      assert.ok(
        ACTIONS.has(m[1]),
        `${file}: action ${m[1]} is not known to run on the Gitea runner`,
      );
    }
  }
});

test('every github.* context a workflow reads is one Gitea provides', () => {
  for (const { file, text } of workflows()) {
    for (const m of text.matchAll(/\$\{\{[^}]*?\bgithub\.([a-z_.]+)/g)) {
      assert.ok(
        CONTEXTS.has(m[1]),
        `${file}: github.${m[1]} is not on the list of supported contexts`,
      );
    }
  }
});

test('every runs-on label is served by the runner configuration', () => {
  assert.ok(LABELS.includes('ubuntu-latest'));
  for (const { file, doc } of workflows()) {
    for (const [name, job] of Object.entries(doc.jobs)) {
      assert.ok(
        LABELS.includes(job['runs-on']),
        `${file}: job ${name} runs on ${job['runs-on']}, not a runner label`,
      );
    }
  }
});

test('no job asks for service containers or a job container (the runner uses the host network)', () => {
  for (const { file, doc } of workflows()) {
    for (const [name, job] of Object.entries(doc.jobs)) {
      assert.equal(job.services, undefined, `${file}: job ${name} uses services:`);
      assert.equal(job.container, undefined, `${file}: job ${name} uses container:`);
    }
  }
});

test('the runner configuration template is valid YAML with one job at a time', () => {
  const cfg = parse(
    readFileSync(join(RUNNER, 'config.yaml.tpl'), 'utf8')
      .replaceAll('@CI_UID@', '1001')
      .replaceAll('@CI_HOME@', '/home/ci-runner'),
  );
  assert.equal(cfg.runner.capacity, 1);
  assert.equal(cfg.container.privileged, false);
  assert.equal(cfg.container.bind_workdir, true);
  assert.equal(cfg.container.docker_host, 'automount');
});

test('the image pins what versions.env names, and the unit does not run as root', () => {
  const dockerfile = readFileSync(join(RUNNER, 'Dockerfile'), 'utf8');
  const versions = readFileSync(join(RUNNER, 'versions.env'), 'utf8');
  assert.match(dockerfile, /^FROM ubuntu:24\.04$/m);
  for (const key of ['NODE_VERSION', 'TEMURIN_VERSION']) {
    assert.match(versions, new RegExp(`^${key}=\\S+$`, 'm'));
    assert.match(dockerfile, new RegExp(`ARG ${key}`));
  }
  assert.match(readFileSync(join(RUNNER, 'act-runner.service.tpl'), 'utf8'), /^User=@CI_USER@$/m);
});
