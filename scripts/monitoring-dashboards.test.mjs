import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  OUT,
  dashboard,
  lint,
  overview,
  render,
  root,
  services,
} from './monitoring-dashboards.mjs';

test('every deployed app and the scan worker has a dashboard file', () => {
  const files = Object.keys(render());
  for (const s of services()) assert.ok(files.includes(`${s.name}.json`), s.name);
  assert.ok(files.includes('platform-overview.json'));
  assert.ok(services().length >= 18);
});

test('generated dashboards are valid, queries exist and ids are unique', () => {
  for (const [file, content] of Object.entries(render())) {
    if (file.endsWith('.json')) assert.deepEqual(lint(file, JSON.parse(content)), [], file);
  }
});

test('Spring services get RED and JVM rows, the BFF only container panels and a note', () => {
  const spring = dashboard({ name: 'filing-service', kind: 'spring' });
  const titles = spring.panels.map((p) => p.title);
  assert.ok(titles.includes('Error ratio (5xx)'));
  assert.ok(titles.includes('Heap used and committed'));
  const bff = dashboard({ name: 'bff', kind: 'node' });
  assert.ok(!bff.panels.some((p) => p.title === 'Error ratio (5xx)'));
  assert.ok(bff.panels.some((p) => p.type === 'text'));
});

test('queries select the service and never hold personal data labels', () => {
  const text = JSON.stringify(dashboard({ name: 'tax-engine', kind: 'spring' }));
  assert.match(text, /service=\\"tax-engine\\"/);
  assert.doesNotMatch(text, /user|egn|email|iban/i);
  assert.ok(JSON.stringify(overview()).includes('ALERTS'));
});

test('files in the repository equal the generator output', () => {
  for (const [file, content] of Object.entries(render())) {
    assert.equal(
      readFileSync(path.join(OUT, file), 'utf8'),
      content,
      `${path.relative(root, path.join(OUT, file))}: run pnpm monitoring:dashboards`,
    );
  }
});
