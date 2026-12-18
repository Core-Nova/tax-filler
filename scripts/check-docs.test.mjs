import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkDocs, checkTypes, linkTargets, parseTypes } from './check-docs.mjs';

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
    'docs/engineering/service-types.yaml':
      'types:\n  - client app\nfolders:\n  apps/x: client app\n',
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

const TYPES =
  'types:\n  - library\n  - scripts\nfolders:\n  libs/a: library # note\n  scripts: scripts\n';

test('parseTypes reads the type list and the folder lines', () => {
  const { types, folders } = parseTypes(TYPES);
  assert.deepEqual(types, ['library', 'scripts']);
  assert.equal(folders.get('libs/a'), 'library');
  assert.equal(folders.get('scripts'), 'scripts');
});

test('checkTypes passes when every folder has a known type', () => {
  const root = repo({
    'docs/engineering/service-types.yaml': TYPES,
    'libs/a/x': '1',
    'scripts/y': '1',
  });
  try {
    assert.deepEqual(checkTypes(root), []);
  } finally {
    rmSync(root, { recursive: true });
  }
});

test('checkTypes fails on an untyped folder, a missing folder and an unknown type', () => {
  const root = repo({
    'docs/engineering/service-types.yaml': TYPES + '  libs/gone: library\n  libs/b: gadget\n',
    'libs/a/x': '1',
    'libs/b/x': '1',
    'libs/c/x': '1',
    'scripts/y': '1',
  });
  try {
    const problems = checkTypes(root);
    assert.ok(problems.includes('libs/c has no type in docs/engineering/service-types.yaml'));
    assert.ok(problems.includes('docs/engineering/service-types.yaml: libs/gone is not a folder'));
    assert.ok(
      problems.includes('docs/engineering/service-types.yaml: libs/b has unknown type "gadget"'),
    );
  } finally {
    rmSync(root, { recursive: true });
  }
});
