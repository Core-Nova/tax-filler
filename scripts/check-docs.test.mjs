import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkDocs, linkTargets } from './check-docs.mjs';

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'docs-check-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
}

test('linkTargets keeps relative links and drops urls, anchors and code', () => {
  const md =
    '[a](../x/README.md) [b](https://e.org) [c](#top) [d](y.md#sec) `[e](nope.md)`\n```\n[f](nope.md)\n```';
  assert.deepEqual(linkTargets(md), ['../x/README.md', 'y.md']);
});

test('passes when every document is linked and links resolve', () => {
  const root = repo({
    'docs/README.md': '[a](../apps/README.md) [s](../apps/x/SKILL.md)',
    'apps/README.md': '[back](../docs/README.md)',
    'apps/x/SKILL.md': 'x',
    'node_modules/pkg/README.md': 'ignored',
  });
  try {
    assert.deepEqual(checkDocs(root), []);
  } finally {
    rmSync(root, { recursive: true });
  }
});

test('fails on an unlinked README and on a broken link', () => {
  const root = repo({
    'docs/README.md': '[a](../apps/README.md) [gone](../missing/README.md)',
    'apps/README.md': 'a',
    'libs/README.md': 'not linked',
    'libs/web/SKILL.md': '[bad](nowhere.md)',
  });
  try {
    const problems = checkDocs(root);
    assert.ok(problems.includes('libs/README.md is not linked from docs/README.md'));
    assert.ok(problems.includes('libs/web/SKILL.md is not linked from docs/README.md'));
    assert.ok(problems.includes('docs/README.md: broken link to ../missing/README.md'));
    assert.ok(problems.includes('libs/web/SKILL.md: broken link to nowhere.md'));
  } finally {
    rmSync(root, { recursive: true });
  }
});
