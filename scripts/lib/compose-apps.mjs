// The container stack (docker-compose.apps.yml): every application image next to the data stores of docker-compose.yml.
// Derived from the cluster manifests (deploy/k8s/base/apps), so a service, a setting or an address is written once:
// the addresses inside the cluster become container names, the public https addresses are left out (the services then
// use their development defaults on localhost) and the Secrets become the public development values.
// Written by scripts/compose-gen.mjs (`pnpm stack:gen`), started by scripts/stack.mjs (`pnpm stack:up`).
import { bffEnv, serviceEnv } from './dev-stack-env.mjs';

/** Port on this computer per workload (README, "The parts and their ports"); a worker listens on none. */
export const PORTS = {
  bff: 8080,
  'identity-service': 8081,
  'tax-engine': 8083,
  'filing-service': 8084,
  'document-service': 8085,
  'notification-service': 8086,
  'admin-service': 8087,
  'submission-service': 8089,
  'audit-service': 8090,
  'practice-service': 8091,
  'work-service': 8092,
  'conversation-service': 8093,
  'compliance-service': 8094,
  'insights-service': 8095,
  'billing-service': 8096,
  'accounting-service': 8097,
};
/** What the edge container serves: the web app and the admin panel, each with /api of the BFF on the same origin. */
export const EDGE_PORTS = { client: 8082, 'admin-web': 8088 };
const WEB = Object.keys(EDGE_PORTS);

// Settings of the cluster that must not reach a stack on http://localhost: https cookies, the pod network's proxies.
const CLUSTER_ONLY = new Set([
  'COOKIE_SECURE',
  'IDENTITY_COOKIE_SECURE',
  'IDENTITY_COOKIE_NAME',
  'IDENTITY_FLAGS_ENABLED',
  'GOOGLE_ISSUER',
  'GOOGLE_CLIENT_ID',
]);
// Addresses a browser uses, where the development default of the service is not enough inside a container.
const EXTRA = {
  bff: { TRUST_PROXY: '1', ...bffEnv() }, // one proxy in front: the edge container
  'document-service': { S3_PUBLIC_ENDPOINT: 'http://localhost:${S3_PORT:-8333}' },
};
const SECRETS = {
  SERVICE_DB_PASSWORD: '${SERVICE_DB_PASSWORD:-dev-service}',
  REDIS_PASSWORD: '${REDIS_PASSWORD:-dev-redis}',
  S3_ACCESS_KEY: 'dev-s3-access',
  S3_SECRET_KEY: 'dev-s3-secret',
};

/** An address inside the cluster as the container network names it. */
export function containerHost(value) {
  return value
    .replaceAll('seaweedfs.taxfiller-data.svc', 's3')
    .replaceAll('.taxfiller-data.svc', '')
    .replaceAll('.taxfiller.svc', '');
}

/** The development value of a Secret key, or null: the service then uses the default in its own configuration. */
function secretValue(key) {
  if (key in SECRETS) return SECRETS[key];
  const nats = /^NATS_PASSWORD_(.+)$/.exec(key);
  return nats ? `dev-nats-${nats[1].toLowerCase().replaceAll('_', '-')}` : null;
}

/** Name dev-stack uses for a workload: identity-service -> identity. */
const shortName = (name) => name.replace(/-service$/, '');

/** `http://localhost:<port>` of another service -> its container; an address a browser opens stays. */
function insideAddress(value) {
  return value.replace(/^http:\/\/localhost:(\d+)(\/oauth2\/token)?$/, (all, port, rest = '') => {
    const name = Object.keys(PORTS).find((n) => PORTS[n] === Number(port));
    return name ? `http://${name}:${port}${rest}` : all;
  });
}

/** What dev-stack gives the service without --e2e: the machine clients' development secrets, identity's dev profile. */
function developmentEnv(name) {
  const env =
    name === 'bff' || name.startsWith('document') ? {} : serviceEnv(shortName(name), false);
  return Object.fromEntries(Object.entries(env).map(([k, v]) => [k, insideAddress(v)]));
}

/** Environment of one container from its ConfigMap and its `env` list. */
export function containerEnv(name, configMap, envList) {
  const env = {};
  for (const [key, raw] of Object.entries(configMap)) {
    const value = String(raw);
    if (CLUSTER_ONLY.has(key) || value.includes('taxfiller.localhost')) continue;
    env[key] = containerHost(value);
  }
  for (const { name: key, value, valueFrom } of envList) {
    const secret = valueFrom && secretValue(valueFrom.secretKeyRef.key);
    if (valueFrom && secret === null) continue;
    env[key] = secret ?? containerHost(String(value));
  }
  for (const [key, value] of Object.entries(env))
    env[key] = value.replace(/\$\(([A-Z0-9_]+)\)/g, (_all, other) => env[other]);
  const base = name.startsWith('document-worker-') ? 'document-service' : name;
  return { ...env, ...developmentEnv(name), ...EXTRA[base] };
}

function healthcheck(name, port, path) {
  const url = `http://127.0.0.1:${port}${path}`;
  const test =
    {
      bff: [
        'CMD',
        'node',
        '-e',
        `fetch('${url}').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))`,
      ],
      'document-service': [
        'CMD',
        'python',
        '-c',
        `import urllib.request as u; u.urlopen('${url}', timeout=4)`,
      ],
    }[name] ??
    (WEB.includes(name) ? ['CMD', 'wget', '-qO-', url] : ['CMD', 'curl', '-fsS', '-m', '4', url]);
  return { test, interval: '5s', timeout: '5s', start_period: '180s', retries: 12 };
}

const memory = (limit) => limit.replace(/Mi$/, 'm').replace(/Gi$/, 'g');

function dockerfileOf(name) {
  if (name === 'admin-web') return { dockerfile: 'apps/admin/Dockerfile' };
  if (name === 'bff' || name === 'client') return { dockerfile: `apps/${name}/Dockerfile` };
  const worker = /^document-worker-(.+)$/.exec(name);
  if (worker)
    return { dockerfile: 'services/document-service/Dockerfile', target: `worker-${worker[1]}` };
  return { dockerfile: `services/${name}/Dockerfile` };
}

/** The compose service of one Deployment. `configMaps`: data per ConfigMap name. */
function composeService(deployment, configMaps) {
  const { name } = deployment.metadata;
  const [c] = deployment.spec.template.spec.containers;
  const config = Object.assign(
    {},
    ...(c.envFrom ?? []).map((f) => configMaps[f.configMapRef.name]),
  );
  const port = c.ports.find((p) => p.name === 'http')?.containerPort;
  const out = {
    image: `taxfiller/${name}:dev`,
    build: { context: '.', ...dockerfileOf(name) },
  };
  if (c.command) out.command = c.command;
  const environment = containerEnv(name, config, c.env ?? []);
  if (Object.keys(environment).length) out.environment = environment;
  if (PORTS[name]) out.ports = [`127.0.0.1:${PORTS[name]}:${port}`];
  out.networks = { default: { aliases: [`${name}.taxfiller.svc`] } };
  const stores = Object.values(environment).join(' ');
  const needs = ['postgres', 'redis', 'nats', 's3'].filter((s) =>
    new RegExp(`[/@=]${s}[: ]`).test(stores),
  );
  if (needs.length)
    out.depends_on = Object.fromEntries(needs.map((s) => [s, { condition: 'service_healthy' }]));
  if (port && c.readinessProbe?.httpGet)
    out.healthcheck = healthcheck(name, port, c.readinessProbe.httpGet.path);
  // as in the cluster: no root, a read-only file system with a writable /tmp, no capabilities, the same memory limit
  return {
    ...out,
    read_only: true,
    tmpfs: ['/tmp'],
    cap_drop: ['ALL'],
    security_opt: ['no-new-privileges:true'],
    mem_limit: memory(c.resources.limits.memory),
    restart: 'unless-stopped',
  };
}

function edge() {
  return {
    image: 'nginxinc/nginx-unprivileged:stable-alpine',
    ports: WEB.map((n) => `127.0.0.1:${EDGE_PORTS[n]}:${EDGE_PORTS[n]}`),
    volumes: ['./infra/docker/stack-edge.conf:/etc/nginx/conf.d/default.conf:ro'],
    depends_on: Object.fromEntries(
      ['bff', ...WEB].map((n) => [n, { condition: 'service_healthy' }]),
    ),
    healthcheck: { ...healthcheck('client', EDGE_PORTS.client, '/healthz'), start_period: '30s' },
    read_only: true,
    tmpfs: ['/tmp'],
    cap_drop: ['ALL'],
    security_opt: ['no-new-privileges:true'],
    mem_limit: '64m',
    restart: 'unless-stopped',
  };
}

/** The compose document for the manifests `docs` (parsed YAML documents of deploy/k8s/base/apps). */
export function composeApps(docs) {
  const configMaps = {};
  for (const d of docs) if (d.kind === 'ConfigMap') configMaps[d.metadata.name] = d.data;
  const services = {};
  for (const d of docs) {
    // Kong is in docker-compose.yml already (profile gateway)
    if (d.kind !== 'Deployment' || d.metadata.name === 'kong') continue;
    services[d.metadata.name] = composeService(d, configMaps);
  }
  // the staff accounts' passwords, in the same git-ignored file dev:stack writes (scripts/stack.mjs creates it)
  const identity = services['identity-service'];
  if (identity) {
    identity.environment.DEV_ADMINS_FILE = '/run/taxfiller/dev-admins.env';
    identity.volumes = ['./dev-admins.env:/run/taxfiller/dev-admins.env'];
  }
  return { services: { ...services, edge: edge() } };
}

/** Names of the application containers of the stack, in the order they are written. */
export const appNames = (doc) => Object.keys(doc.services);

const flagVariable = (name) =>
  name === 'tax-engine'
    ? 'ENGINE_FLAGS_ENABLED'
    : `${shortName(name.replace(/^document-worker-.*/, 'document')).toUpperCase()}_FLAGS_ENABLED`;

/** Extra environment of one container for this run: flags set in the shell and, with e2e, those of dev:stack --e2e. */
function runEnv(name, base, { e2e, shell }) {
  const flags = flagVariable(name);
  const environment = shell[flags] ? { [flags]: shell[flags] } : {};
  if (!e2e || name === 'bff') return environment;
  const key = name.startsWith('document') ? 'document' : shortName(name);
  const added = Object.entries(serviceEnv(key, true, shell)).filter(([k]) => !(k in base));
  return { ...environment, ...Object.fromEntries(added) };
}

/**
 * What differs from run to run, as a compose override: with `e2e` every feature on, as `dev:stack -- --e2e`; flags set
 * in the shell; the user identity-service runs as, so that it can write dev-admins.env. `shell`: the environment.
 */
export function runOverride(doc, { e2e = false, user = null, shell = {} } = {}) {
  const services = {};
  for (const [name, service] of Object.entries(doc.services)) {
    if (name === 'edge' || WEB.includes(name)) continue;
    const environment = runEnv(name, service.environment, { e2e, shell });
    const entry = Object.keys(environment).length ? { environment } : {};
    if (name === 'identity-service' && user) entry.user = user;
    if (Object.keys(entry).length) services[name] = entry;
  }
  return { services };
}
