import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  channelRows,
  discoverContracts,
  escapeHtml,
  isDesignOnly,
  localiseScript,
  renderEvents,
  renderIndex,
  summarise,
} from './api-docs.mjs';

test('discoverContracts lists the yaml files sorted, without the extension', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apidocs-'));
  for (const f of ['b.yaml', 'a.yaml', 'notes.md']) fs.writeFileSync(path.join(dir, f), '');
  assert.deepEqual(discoverContracts(dir), ['a', 'b']);
  fs.rmSync(dir, { recursive: true });
});

test('design-only is read from the marker or the opening of the description', () => {
  assert.equal(isDesignOnly({ 'x-design-only': true }), true);
  assert.equal(
    isDesignOnly({ info: { description: '**Design contract. The service is not built yet**' } }),
    true,
  );
  assert.equal(
    isDesignOnly({ info: { description: 'Feature flags for the admin panel.' } }),
    false,
  );
  assert.equal(isDesignOnly({}), false);
});

test('the index shows the badge for design-only contracts only and links every page', () => {
  const html = renderIndex([
    summarise('a', { info: { title: 'a-service', version: '1' }, paths: { '/x': {} } }),
    summarise('s', {
      info: { title: 's-service', version: '1-draft', description: 'Design contract.' },
    }),
  ]);
  assert.equal(html.match(/design only, not served/g).length, 1);
  assert.match(html, /href="a\.html"/);
  assert.match(html, /href="s\.html"[^]*design only, not served/);
  assert.match(html, /href="events\.html"/);
});

test('channel rows and the events page', () => {
  const rows = channelRows({
    channels: {
      one: { address: 'a.b', description: 'DEPRECATED. Old.\n\nMore.', messages: { m: {} } },
      two: { address: 'c.<d>' },
    },
  });
  assert.equal(rows[0].deprecated, true);
  assert.equal(rows[0].summary, 'DEPRECATED. Old.');
  assert.deepEqual(rows[0].messages, ['m']);
  const html = renderEvents(rows);
  assert.match(html, /c\.&lt;d&gt;/);
  assert.equal(html.match(/<tr>/g).length, 3);
});

test('the CDN script is replaced by the local copy and text is escaped', () => {
  const page =
    '<head><script src="https://cdn.redocly.com/redoc/v2.5.3/bundles/redoc.standalone.js"></script></head>';
  assert.equal(
    localiseScript(page),
    '<head><script src="assets/redoc.standalone.js"></script></head>',
  );
  assert.equal(escapeHtml('<a href="x">&'), '&lt;a href=&quot;x&quot;&gt;&amp;');
});
