import assert from 'node:assert/strict';
import test from 'node:test';
import {
  breakingArgs,
  compareTags,
  latestReleaseTag,
  specNames,
  verdict,
} from './contracts-diff.mjs';

test('the latest release tag is the highest version, not the last in the list', () => {
  assert.equal(latestReleaseTag(['v1.2.0', 'v1.10.0', 'v1.9.9', 'v0.20.0']), 'v1.10.0');
  assert.equal(latestReleaseTag(['v2.0.0-rc.1', 'v2.0.0', 'v1.9.0']), 'v2.0.0');
  assert.equal(latestReleaseTag(['v2.0.0-rc.1', 'v1.9.0']), 'v2.0.0-rc.1');
});

test('tags that are not releases are ignored, and no tag gives null', () => {
  assert.equal(latestReleaseTag(['latest', 'v1', 'release-3', 'v1.0', '', ' v1.0.1 \n']), 'v1.0.1');
  assert.equal(latestReleaseTag(['latest', 'v1']), null);
  assert.equal(latestReleaseTag([]), null);
});

test('pre-releases order below their release', () => {
  assert.ok(compareTags('v1.0.0-rc.1', 'v1.0.0') < 0);
  assert.ok(compareTags('v1.0.0-rc.2', 'v1.0.0-rc.1') > 0);
  assert.equal(compareTags('v1.0.0', 'v1.0.0'), 0);
});

test('spec names come from a git listing and keep only yaml files', () => {
  const listing =
    'contracts/openapi/audit.yaml\ncontracts/openapi/bff.yaml\ncontracts/openapi/notes.md\n';
  assert.deepEqual(specNames(listing), ['audit.yaml', 'bff.yaml']);
});

test('oasdiff is asked for errors only', () => {
  assert.deepEqual(breakingArgs('a.yaml', 'b.yaml'), [
    'breaking',
    '--fail-on',
    'ERR',
    'a.yaml',
    'b.yaml',
  ]);
});

test('a run is ok, breaking or an error', () => {
  assert.equal(verdict({ status: 0, stdout: '', stderr: '' }).kind, 'ok');
  assert.equal(
    verdict({ status: 1, stdout: '1 changes: 1 error, 0 warning, 0 info\nerror\t[x]', stderr: '' })
      .kind,
    'breaking',
  );
  assert.equal(verdict({ status: 1, stdout: '', stderr: 'Error: cannot read file' }).kind, 'error');
  assert.equal(verdict({ status: 125, stdout: '', stderr: 'docker: no such image' }).kind, 'error');
  assert.equal(verdict({ status: null, error: new Error('timeout') }).kind, 'error');
});
