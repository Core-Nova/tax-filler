// Database connections: every pool at its limit, with the most copies prod may run and one more of each during a
// rollout, must fit PostgreSQL's max_connections. A service refused a connection fails its requests and its events, and
// it is never the service that took the last one. Offline: reads the manifests, the generator and the two pool defaults.
//   node --test scripts/db-connections.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';
import { ENVS, files } from './k8s-gen-overlays.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n');
const docs = (text) =>
  parseAllDocuments(text)
    .map((d) => d.toJS())
    .filter(Boolean);

/** PostgreSQL's own superuser slots (3), a backup, the metrics exporter, the operator, a person with psql. */
const RESERVED = 10;
const APPS = 'deploy/k8s/base/apps';
const POOL = {
  kotlin: Number(
    read('libs/web/src/main/kotlin/bg/taxfiller/web/database/DatabasePoolEnvironment.kt').match(
      /"spring\.datasource\.hikari\.maximum-pool-size" to "(\d+)"/,
    )?.[1],
  ),
  python: Number(
    read('services/document-service/src/docscan/config.py').match(
      /"DOCUMENT_DB_POOL_MAX", "(\d+)"/,
    )?.[1],
  ),
};

/** A Deployment that is given a database password: name, pool size and copies started beside the old ones. */
function databaseUser(doc) {
  const env = doc.spec.template.spec.containers.flatMap((c) => c.env ?? []);
  if (!env.some((e) => /DB_PASSWORD$/.test(e.name))) return [];
  const python = env.some((e) => e.name === 'DOCUMENT_DB_URL');
  const surge = doc.spec.strategy?.rollingUpdate?.maxSurge ?? 1;
  return [{ name: doc.metadata.name, pool: python ? POOL.python : POOL.kotlin, surge }];
}

const databaseUsers = () =>
  readdirSync(path.join(root, APPS), { recursive: true })
    .filter((file) => file.endsWith('.yaml'))
    .flatMap((file) => docs(read(path.join(APPS, file))))
    .filter((doc) => doc.kind === 'Deployment')
    .flatMap(databaseUser);

/** The most copies prod may run of a Deployment: its autoscaler's limit, else its fixed count (default 1). */
function mostCopies(name) {
  const prod = files('prod', ENVS.prod);
  const scaler = docs(prod['apps/hpa.yaml']).find((d) => d.spec.scaleTargetRef.name === name);
  if (scaler) return scaler.spec.maxReplicas;
  const fixed = docs(prod['apps/kustomization.yaml'])[0].replicas.find((r) => r.name === name);
  return fixed?.count ?? 1;
}

const LIMITS = {
  'the plain server': Number(
    read('deploy/k8s/base/data/postgres.yaml').match(/max_connections=(\d+)/)?.[1],
  ),
  'the CloudNativePG cluster': Number(
    read('deploy/k8s/base/data-cnpg/cluster.yaml').match(/max_connections: '(\d+)'/)?.[1],
  ),
};

test('every service with a database is counted', () => {
  const layout = read('infra/postgres/init/01-service-databases.sh').match(
    /for svc in ([a-z ]+); do/,
  )[1];
  // document-service reads its database from two Deployments: the API and the scan worker
  assert.equal(databaseUsers().length, layout.trim().split(/\s+/).length + 1);
  assert.ok(POOL.kotlin > 0 && POOL.python > 0, 'both pool defaults are found');
});

test('all pools at their limit, during a rollout of everything, fit the server', () => {
  const lines = databaseUsers().map((u) => ({
    ...u,
    connections: (mostCopies(u.name) + u.surge) * u.pool,
  }));
  const total = lines.reduce((sum, l) => sum + l.connections, RESERVED);
  const table = lines.map((l) => `${l.name} ${l.connections}`).join(', ');
  for (const [server, limit] of Object.entries(LIMITS)) {
    assert.ok(total <= limit, `${total} connections, ${server} allows ${limit}: ${table}`);
  }
});

test('one service cannot take more than its own pools need', () => {
  const roles = docs(read('deploy/k8s/base/data-cnpg/cluster.yaml')).find(
    (d) => d.kind === 'Cluster',
  ).spec.managed.roles;
  const need = Math.max(...databaseUsers().map((u) => (mostCopies(u.name) + u.surge) * u.pool));
  for (const role of roles) assert.ok(role.connectionLimit >= need, role.name);
  const document = databaseUsers().filter((u) => u.name.startsWith('document-'));
  const both = document.reduce((sum, u) => sum + (mostCopies(u.name) + u.surge) * u.pool, 0);
  assert.ok(roles.find((r) => r.name === 'document_svc').connectionLimit >= both);
});
