// Y09: offline checks of the CloudNativePG setup: the per-service database layout, the manifests of the prod cluster, the
// generator's cutover switch, the pinned versions of the install scripts and the Kyverno image list.
//   node --test scripts/cnpg.test.mjs        (pnpm cnpg:test)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';
import { ENVS, cnpgDataParts, files, pgHost } from './k8s-gen-overlays.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8').replaceAll('\r\n', '\n');
const docs = (f) =>
  parseAllDocuments(read(f))
    .map((d) => d.toJS())
    .filter(Boolean);
const BASE = 'deploy/k8s/base/data-cnpg';
const byKind = (kind) => docs(`${BASE}/${kind.file}`).filter((d) => d.kind === kind.kind);

/** The services of the layout, from the init script of the local stack (the source of truth for the layout). */
function layout() {
  const m = read('infra/postgres/init/01-service-databases.sh').match(/for svc in ([a-z ]+); do/);
  assert.ok(m, 'init script lists the services');
  return m[1].trim().split(/\s+/);
}
const SERVICES = layout();

test('the layout has one database and one role per service and the cluster manifests list the same', () => {
  assert.equal(new Set(SERVICES).size, SERVICES.length);
  const cluster = byKind({ file: 'cluster.yaml', kind: 'Cluster' })[0];
  const first = cluster.spec.bootstrap.initdb;
  assert.equal(first.database, SERVICES[0], 'the bootstrap database is the first of the layout');
  assert.equal(first.owner, `${SERVICES[0]}_svc`);
  const roles = cluster.spec.managed.roles.map((r) => r.name);
  assert.deepEqual(
    roles,
    SERVICES.slice(1).map((s) => `${s}_svc`),
  );
  const databases = byKind({ file: 'databases.yaml', kind: 'Database' });
  assert.deepEqual(
    databases.map((d) => [d.spec.name, d.spec.owner]),
    SERVICES.slice(1).map((s) => [s, `${s}_svc`]),
  );
  for (const d of databases) {
    assert.equal(d.spec.cluster.name, 'pg');
    assert.equal(
      d.spec.databaseReclaimPolicy,
      'retain',
      'deleting an object never drops a database',
    );
  }
  // services never share a database: every role is the owner of exactly one
  const owners = [first.owner, ...databases.map((d) => d.spec.owner)];
  assert.equal(new Set(owners).size, SERVICES.length);
});

test('the other lists of the layout agree', () => {
  for (const f of ['scripts/lib/cnpg-lib.sh', 'scripts/vm-k8s-cnpg.sh']) {
    const m = read(f).match(/^SERVICES="([a-z ]+)"/m);
    assert.ok(m, f);
    assert.deepEqual(m[1].split(' '), SERVICES, f);
  }
  const init = read('deploy/k8s/base/data/postgres.yaml').match(/for svc in ([a-z ]+); do/);
  assert.deepEqual(init[1].trim().split(/\s+/), SERVICES, 'base/data/postgres.yaml (old server)');
});

test('role passwords come from Secrets outside git, never from the manifests', () => {
  const cluster = byKind({ file: 'cluster.yaml', kind: 'Cluster' })[0];
  const names = [
    cluster.spec.bootstrap.initdb.secret.name,
    ...cluster.spec.managed.roles.map((r) => r.passwordSecret.name),
  ];
  assert.deepEqual(
    names,
    SERVICES.map((s) => `pg-role-${s}`),
  );
  const script = read('scripts/vm-k8s-cnpg.sh');
  assert.match(script, /"pg-role-\$svc"/);
  assert.match(script, /pg-backup-s3/);
  for (const f of [
    'cluster.yaml',
    'databases.yaml',
    'objectstore.yaml',
    'backup.yaml',
    'bucket-job.yaml',
  ]) {
    assert.doesNotMatch(read(`${BASE}/${f}`), /\bpassword:\s*\S|CHANGE_ME|kind: Secret/i, f);
  }
  assert.doesNotMatch(script, /--from-literal/, 'no secret value on a command line');
  assert.equal(cluster.spec.enableSuperuserAccess, false);
  // no personal or tax data in logs: statements are never logged with their bound values
  const params = cluster.spec.postgresql.parameters;
  assert.equal(params.log_parameter_max_length, '0');
  assert.equal(params.log_parameter_max_length_on_error, '0');
  assert.equal(params.log_min_duration_statement, undefined);
  assert.equal(params.log_statement, undefined);
});

test('the prod cluster has a replica, WAL archiving, nightly backups with retention and sized resources', () => {
  const cluster = byKind({ file: 'cluster.yaml', kind: 'Cluster' })[0];
  assert.equal(cluster.metadata.name, 'pg');
  assert.equal(cluster.spec.instances, 2);
  assert.match(
    cluster.spec.imageName,
    /^ghcr\.io\/cloudnative-pg\/postgresql:16\.\d+-minimal-[a-z]+@sha256:[0-9a-f]{64}$/,
  );
  assert.equal(cluster.spec.storage.storageClass, 'local-path');
  const { requests, limits } = cluster.spec.resources;
  assert.ok(requests.cpu && requests.memory && limits.memory, 'Kyverno tf-require-resources');
  const plugin = cluster.spec.plugins.find((p) => p.name === 'barman-cloud.cloudnative-pg.io');
  assert.equal(plugin.isWALArchiver, true);
  const store = byKind({ file: 'objectstore.yaml', kind: 'ObjectStore' })[0];
  assert.equal(plugin.parameters.barmanObjectName, store.metadata.name);
  assert.match(store.spec.retentionPolicy, /^\d+d$/);
  assert.equal(store.spec.configuration.destinationPath, 's3://pg-backups/');
  assert.equal(
    store.spec.configuration.endpointURL,
    'http://seaweedfs:8333',
    'same namespace, no per-env rewrite',
  );
  assert.ok(store.spec.instanceSidecarConfiguration.resources.limits.memory);
  const backup = byKind({ file: 'backup.yaml', kind: 'ScheduledBackup' })[0];
  assert.equal(backup.spec.cluster.name, 'pg');
  assert.equal(backup.spec.method, 'plugin');
  assert.match(backup.spec.schedule, /^0 0 \d+ \* \* \*$/, 'six fields, once a day');
  const job = byKind({ file: 'bucket-job.yaml', kind: 'Job' })[0];
  assert.match(
    job.spec.template.spec.containers[0].command.join(' '),
    /s3\.bucket\.create -name pg-backups/,
  );
  assert.equal(
    job.spec.template.metadata.labels.app,
    'seaweedfs-buckets',
    'admitted by allow-bucket-job',
  );
});

test('network policies let the instances, the operator, Prometheus and the archive talk, nothing else is opened', () => {
  const nps = docs(`${BASE}/networkpolicy.yaml`);
  const instances = nps.find((n) => n.metadata.name === 'allow-cnpg-instances');
  const ports = instances.spec.ingress.flatMap((r) => r.ports.map((p) => p.port)).sort();
  assert.deepEqual(ports, [5432, 5432, 8000, 8000, 9187]);
  const s3 = nps.find((n) => n.metadata.name === 'allow-cnpg-to-s3');
  assert.deepEqual(s3.spec.ingress[0].ports, [{ protocol: 'TCP', port: 8333 }]);
  assert.equal(nps.length, 2);
});

test('every image the base names is allowed by the Kyverno registry list', () => {
  const src = read('deploy/platform/kyverno/policy-src/image-registries.yaml');
  const block = src.match(/- name: allowed\n\s+expression: >-\n([\s\S]*?)\n\s+- name: foreign/)[1];
  const allowed = [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const cluster = byKind({ file: 'cluster.yaml', kind: 'Cluster' })[0];
  const job = byKind({ file: 'bucket-job.yaml', kind: 'Job' })[0];
  for (const image of [
    cluster.spec.imageName,
    job.spec.template.spec.containers[0].image,
    'ghcr.io/cloudnative-pg/cloudnative-pg:1.30.2', // operator image: the init container of every instance pod
    'ghcr.io/cloudnative-pg/plugin-barman-cloud-sidecar:v0.16.0',
  ]) {
    assert.ok(
      allowed.some((p) => image.startsWith(p)),
      image,
    );
  }
  assert.ok(
    allowed.includes('ghcr.io/cloudnative-pg/'),
    'with the trailing slash: no look-alike prefix',
  );
});

test('the install scripts pin the same versions and checksums', () => {
  const install = read('scripts/vm-k8s-cnpg.sh');
  const check = read('scripts/vm-cnpg-check.sh');
  for (const key of [
    'OPERATOR_CHART_VERSION',
    'OPERATOR_CHART_SHA256',
    'PLUGIN_CHART_VERSION',
    'PLUGIN_CHART_SHA256',
    'HELM_SHA256',
  ]) {
    const a = install.match(new RegExp(`^${key}=(?:"\\$\\{${key}:-)?([0-9A-Za-z.]+)`, 'm'));
    const b = check.match(new RegExp(`^${key}=(?:"\\$\\{${key}:-)?([0-9A-Za-z.]+)`, 'm'));
    assert.ok(a && b, key);
    assert.equal(a[1], b[1], key);
    if (key.endsWith('SHA256')) assert.match(a[1], /^[0-9a-f]{64}$/, key);
  }
  assert.match(install, /sha256sum -c -/);
  assert.match(install, /helm upgrade --install/, 'idempotent');
});

test('the scripts follow the repository rules', () => {
  for (const f of [
    'scripts/vm-k8s-cnpg.sh',
    'scripts/vm-cnpg-check.sh',
    'scripts/vm-cnpg-migrate.sh',
    'scripts/vm-cnpg-ops.sh',
    'scripts/lib/cnpg-lib.sh',
  ]) {
    const text = read(f);
    assert.match(text.split('\n')[0], /^#!\/usr\/bin\/env bash$/, f);
    assert.doesNotMatch(
      text,
      /\/mnt\/c|C:\\|docker desktop/i,
      `${f}: no host path, no Docker Desktop`,
    );
    if (!f.endsWith('lib/cnpg-lib.sh')) assert.match(text, /^set -euo pipefail$/m, f);
    assert.doesNotMatch(text, /git (push|stash|checkout|reset)/, f);
  }
  // the migration refuses to overwrite live data
  assert.match(read('scripts/vm-cnpg-migrate.sh'), /cutover_done && die/);
});

// ---- generator ---------------------------------------------------------------------------------------------------------

const prod = (cnpg) => files('prod', { ...ENVS.prod, cnpg });
const DB_URL = /(_DB_URL): jdbc:postgresql:\/\/[^/]+\/\w+/g;

test('no environment carries the cluster while CloudNativePG is not installed (owner, 2026-12-21)', () => {
  assert.equal(ENVS.prod.cnpg, null, 'prod keeps the plain PostgreSQL');
  for (const env of ['dev', 'staging']) assert.equal(ENVS[env].cnpg, undefined);
  for (const env of ['dev', 'staging', 'prod']) {
    assert.doesNotMatch(files(env, ENVS[env])['data/kustomization.yaml'], /data-cnpg|Cluster/, env);
  }
  assert.equal(pgHost(ENVS.prod, 'taxfiller-prod-data'), 'postgres.taxfiller-prod-data.svc');
});

test('turned on again, prod keeps the old server until the cutover flag is set', () => {
  const out = prod({ cutover: false, retireOldPostgres: false });
  assert.match(out['data/kustomization.yaml'], /\.\.\/\.\.\/\.\.\/base\/data-cnpg/);
  assert.match(out['data/kustomization.yaml'], /priorityClassName":"taxfiller-prod"/);
  assert.equal(pgHost(ENVS.prod, 'taxfiller-prod-data'), 'postgres.taxfiller-prod-data.svc');
  assert.doesNotMatch(out['apps/kustomization.yaml'], /pg-rw/);
});

test('with the cutover flag every service database URL names pg-rw, in the data namespace of the environment', () => {
  const out = prod({ cutover: true, retireOldPostgres: false })['apps/kustomization.yaml'];
  const urls = [...out.matchAll(/"value": "(jdbc:postgresql:\/\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(urls.length >= 11, `URLs found: ${urls.length}`);
  const names = new Set();
  for (const u of urls) {
    assert.match(u, /^jdbc:postgresql:\/\/pg-rw\.taxfiller-prod-data\.svc:5432\/[a-z]+$/, u);
    names.add(u.split('/').pop());
  }
  // admin-service and audit-service are not in the base kustomization yet (deploy/README): no overlay patch to switch;
  // document-service takes a libpq string (asserted below)
  for (const s of SERVICES.filter((s) => !['admin', 'audit', 'document'].includes(s)))
    assert.ok(names.has(s), `${s} has a URL`);
  assert.match(
    out,
    /host=pg-rw\.taxfiller-prod-data\.svc port=5432 dbname=document user=document_svc/,
  );
  assert.doesNotMatch(
    out,
    /postgres\.taxfiller-prod-data\.svc/,
    'no service still points at the old server',
  );
  assert.equal(
    [...out.matchAll(DB_URL)].length,
    0,
    'the generator writes JSON patches, not plain URLs',
  );
});

test('the old server is only removed when asked, and its volume is never deleted by the overlay', () => {
  const keep = cnpgDataParts({ ...ENVS.prod, cnpg: { cutover: true, retireOldPostgres: false } });
  assert.doesNotMatch(keep.patches, /\$patch/);
  const gone = cnpgDataParts({ ...ENVS.prod, cnpg: { cutover: true, retireOldPostgres: true } });
  for (const n of [
    'StatefulSet, name: postgres',
    'Service, name: postgres',
    'ConfigMap, name: postgres-init',
  ]) {
    assert.ok(gone.patches.includes(n), n);
  }
  assert.doesNotMatch(gone.patches, /PersistentVolumeClaim/);
  assert.deepEqual(cnpgDataParts({ ...ENVS.dev }), { resources: '', patches: '' });
});

/** The number a quota line gives for `key` (Gi for sizes). */
function quotaValue(quota, key) {
  return parseFloat(quota.match(new RegExp(`${key.replace('.', '\\.')}: '?([\\d.]+)`))[1]);
}

test('the prod data quota has room for the cluster, its volumes, a restore test and the stores', () => {
  const q = files('prod', ENVS.prod)['data/quota.yaml'];
  assert.ok(quotaValue(q, 'requests.memory') >= 3);
  assert.ok(
    quotaValue(q, 'requests.storage') >= 24,
    'two 5 Gi volumes, a 5 Gi restore volume, the old stores',
  );
  assert.ok(quotaValue(q, 'persistentvolumeclaims') >= 10);
  assert.ok(quotaValue(q, 'pods') >= 16);
  const dev = files('dev', ENVS.dev)['data/quota.yaml'];
  assert.match(dev, /requests\.storage: 12Gi/, 'other environments keep the default');
});

test('the monitoring and restore manifests and the docs exist and are linked', () => {
  for (const f of [
    'deploy/platform/cnpg/namespace.yaml',
    'deploy/platform/cnpg/operator-values.yaml',
    'deploy/platform/cnpg/plugin-values.yaml',
    'deploy/platform/cnpg/restore-test.yaml',
    'deploy/platform/cnpg/monitoring/kustomization.yaml',
    'deploy/platform/cnpg/README.md',
  ]) {
    assert.ok(existsSync(path.join(root, f)), f);
  }
  const rules = docs('deploy/platform/cnpg/monitoring/rules.yaml')[0];
  assert.ok(rules.spec.groups[0].rules.length >= 4);
  const runbook = read('docs/operations/runbook.md');
  for (const needle of [
    'vm-k8s-cnpg.sh',
    'vm-cnpg-migrate.sh',
    'vm-cnpg-ops.sh',
    'restore-test',
    'failover',
    'cutover',
  ]) {
    assert.ok(runbook.includes(needle), `runbook mentions ${needle}`);
  }
  assert.match(read('docs/README.md'), /deploy\/platform\/cnpg\/README\.md/);
});
