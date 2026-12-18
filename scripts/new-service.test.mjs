import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  addToSettings,
  createService,
  manualSteps,
  nameProblem,
  nextFreePort,
  placeholderValues,
  renderTemplate,
  replacePlaceholders,
  sortKotlinImports,
  TEMPLATE,
  targetPath,
  templateFiles,
} from './new-service.mjs';

const SETTINGS = `rootProject.name = "x"

include(
    "libs:common",
    "services:identity-service",
    "services:audit-service",
)
`;

/** A throwaway repository root with settings.gradle.kts and one service on port 8095. */
function scratchRoot() {
  const root = mkdtempSync(join(tmpdir(), 'new-service-'));
  writeFileSync(join(root, 'settings.gradle.kts'), SETTINGS);
  const resources = join(root, 'services', 'audit-service', 'src', 'main', 'resources');
  mkdirSync(resources, { recursive: true });
  writeFileSync(
    join(resources, 'application.yml'),
    'server:\n  port: 8095\n\nspring:\n  port: 9999\n',
  );
  return root;
}

test('placeholder values of a two-word service', () => {
  assert.deepEqual(placeholderValues('case-notes-service', 8097), {
    name: 'case-notes-service',
    short: 'case-notes',
    package: 'casenotes',
    snake: 'case_notes',
    NAME: 'CASE_NOTES',
    Name: 'CaseNotes',
    port: '8097',
  });
  assert.equal(placeholderValues('tax-engine', 1).short, 'tax-engine');
});

test('placeholders next to underscores are replaced whole', () => {
  const values = placeholderValues('greeting-service', 8097);
  assert.equal(replacePlaceholders('${__NAME___DB_URL:x}', values), '${GREETING_DB_URL:x}');
  assert.equal(replacePlaceholders('V1____snake__.sql', values), 'V1__greeting.sql');
  assert.equal(replacePlaceholders('__snake___svc', values), 'greeting_svc');
  assert.equal(
    replacePlaceholders('class __Name__Application // __name__ __port__', values),
    'class GreetingApplication // greeting-service 8097',
  );
});

test('names: kebab case, not too long, no Kotlin keyword as the package', () => {
  assert.equal(nameProblem('greeting-service'), null);
  assert.equal(nameProblem('tax2-engine'), null);
  for (const bad of [
    'Greeting',
    'greeting_service',
    '-x',
    'x-',
    'a--b',
    '',
    undefined,
    'a'.repeat(41),
  ]) {
    assert.notEqual(nameProblem(bad), null, String(bad));
  }
  assert.match(nameProblem('object-service'), /keyword/);
});

test('the module goes after the last service, once', () => {
  const out = addToSettings(SETTINGS, 'greeting-service');
  assert.match(out, /"services:audit-service",\n {4}"services:greeting-service",\n\)/);
  assert.throws(() => addToSettings(out, 'greeting-service'), /already includes/);
  assert.throws(() => addToSettings('include("libs:a")', 'x'), /no "services/);
  const noComma = addToSettings('include(\n    "services:a"\n)', 'b');
  assert.equal(noComma, 'include(\n    "services:a",\n    "services:b",\n)');
});

test('the next port is one above the highest server.port', () => {
  assert.equal(nextFreePort(scratchRoot()), 8096);
  assert.equal(nextFreePort(mkdtempSync(join(tmpdir(), 'empty-'))), 8100);
});

test('template paths map to the service folder and the k8s base', () => {
  const values = placeholderValues('greeting-service', 8097);
  assert.equal(
    targetPath('src/main/kotlin/bg/taxfiller/__package__/__Name__Application.kt', values),
    'services/greeting-service/src/main/kotlin/bg/taxfiller/greeting/GreetingApplication.kt',
  );
  assert.equal(targetPath('README.template.md', values), 'services/greeting-service/README.md');
  assert.equal(targetPath('SKILL.template.md', values), 'services/greeting-service/SKILL.md');
  assert.equal(
    targetPath('k8s/deployment.yaml', values),
    'deploy/k8s/base/apps/greeting-service/deployment.yaml',
  );
});

test('the real template has every part the item asks for and renders without leftovers', () => {
  const files = templateFiles(TEMPLATE);
  for (const part of [
    'build.gradle.kts',
    'Dockerfile',
    'config.schema.yaml',
    'README.template.md',
    'SKILL.template.md',
    'src/main/resources/application.yml',
    'src/main/resources/db/migration/V1____snake__.sql',
    'src/test/kotlin/bg/taxfiller/__package__/ArchitectureTest.kt',
    'k8s/deployment.yaml',
    'k8s/service.yaml',
  ]) {
    assert.ok(files.includes(part), part);
  }
  const rendered = renderTemplate(TEMPLATE, placeholderValues('case-notes-service', 8097));
  for (const { target, content } of rendered) {
    assert.doesNotMatch(`${target}\n${content}`, /__[A-Za-z]+__/, target);
  }
  const sql = rendered.find((f) => f.target.endsWith('.sql'));
  assert.equal(
    sql.target,
    'services/case-notes-service/src/main/resources/db/migration/V1__case_notes.sql',
  );
  assert.match(sql.content, /force row level security/);
});

test('createService writes the service, the k8s base and the settings line, and refuses a second run', () => {
  const root = scratchRoot();
  const { values, files } = createService({ root, name: 'greeting-service' });
  assert.equal(values.port, '8096');
  assert.ok(files.includes('services/greeting-service/build.gradle.kts'));
  assert.ok(existsSync(join(root, 'services/greeting-service/README.md')));
  assert.ok(existsSync(join(root, 'deploy/k8s/base/apps/greeting-service/service.yaml')));
  const yml = readFileSync(
    join(root, 'services/greeting-service/src/main/resources/application.yml'),
    'utf8',
  );
  assert.match(yml, /port: 8096/);
  assert.match(yml, /name: greeting-service/);
  assert.match(
    readFileSync(join(root, 'settings.gradle.kts'), 'utf8'),
    /"services:greeting-service",/,
  );
  assert.throws(() => createService({ root, name: 'greeting-service' }), /already exists/);
  assert.throws(() => createService({ root, name: 'Bad' }), /lower-case/);
});

test('an explicit port wins', () => {
  const { values } = createService({ root: scratchRoot(), name: 'other-service', port: 8123 });
  assert.equal(values.port, '8123');
});

test('the manual steps name the generators and indexes the script leaves alone', () => {
  const steps = manualSteps(placeholderValues('greeting-service', 8097)).join('\n');
  for (const needle of [
    'scripts/k8s-gen-overlays.mjs',
    'deploy/k8s/base/apps/kustomization.yaml',
    'contracts/openapi/greeting.yaml',
    'docs/README.md',
    'flags/registry.yaml',
    'contracts/permissions/catalogue.yaml',
    'infra/postgres/init/01-service-databases.sh',
  ]) {
    assert.ok(steps.includes(needle), needle);
  }
});

test('Kotlin imports are sorted for whatever package the name gives', () => {
  const text = [
    'package bg.taxfiller.zebra.config',
    '',
    'import java.time.Clock',
    'import bg.taxfiller.zebra.model.Flags',
    'import kotlin.math.max',
    'import bg.taxfiller.flags.store.Store',
    'import org.x.Y as Z',
    'import bg.taxfiller.security.authz.Requires',
    'import bg.taxfiller.security.TestTokens',
    'import javax.sql.DataSource',
    '',
    'class A',
  ].join('\n');
  assert.deepEqual(sortKotlinImports(text).split('\n').slice(2, 10), [
    'import bg.taxfiller.flags.store.Store',
    'import bg.taxfiller.security.TestTokens',
    'import bg.taxfiller.security.authz.Requires',
    'import bg.taxfiller.zebra.model.Flags',
    'import java.time.Clock',
    'import javax.sql.DataSource',
    'import kotlin.math.max',
    'import org.x.Y as Z',
  ]);
  assert.equal(sortKotlinImports('class A\n'), 'class A\n');
  for (const name of ['aardvark-service', 'monitor-service', 'zebra-service']) {
    for (const { target, content } of renderTemplate(TEMPLATE, placeholderValues(name, 8097))) {
      if (target.endsWith('.kt')) assert.equal(sortKotlinImports(content), content, target);
    }
  }
});
