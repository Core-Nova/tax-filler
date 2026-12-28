// Generates deploy/k8s/overlays/{dev,staging,prod} from one table. The files are committed (Argo CD
// renders them straight from git); edit the table below and run `pnpm k8s:gen`, never the output.
//   node scripts/k8s-gen-overlays.mjs           write the overlays
//   node scripts/k8s-gen-overlays.mjs --check   fail if the committed files differ (CI, k8s:check)
//
// Releases: when deploy/k8s/releases/prod.json exists (service -> sha256 digest of the image), the prod
// apps overlay pins those images by digest (`name@sha256:...`) through a kustomize `images` block.
// Without the file the prod output is the same as before. See deploy/k8s/releases/README.md.
//
// Canary (OP05, opt-in, off): an environment with `canary: ['bff']` (and `canaryPrometheus: true` for the Prometheus
// analysis) also gets apps/canary.yaml, see scripts/lib/k8s-canary.mjs and runbook section 11. Without it nothing changes.
//   node scripts/k8s-gen-overlays.mjs --canary-preview <dir> [--canary-services bff] [--canary-prometheus]
// writes the prod overlay with the canary switched on into <dir>/deploy/k8s/overlays/prod (outside the repository, for
// the offline check scripts/vm-rollouts-check.sh); it never touches the committed files.
//   node scripts/k8s-gen-overlays.mjs --error-tracking-preview <dir>
// writes all three environments with errorTracking forced on into <dir>/deploy/k8s/overlays (outside the repository; the
// check is `pnpm k8s:render -- --error-tracking`).
//   node scripts/k8s-gen-overlays.mjs --analytics-preview <dir>
// the same with analytics forced on (the reader part only where admin-service is deployed); `pnpm k8s:render:analytics`.
//
// Why a generator: the base manifests name their namespaces and the host in many config values
// (service URLs, the OIDC issuer, Kong's upstreams). Kustomize cannot rewrite text inside a value,
// so each overlay carries explicit patches for them; `kubectl kustomize` plus a leftover scan
// (scripts/k8s-render-overlays.mjs) proves none was missed.
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';
import { kotlinProjects, withDependents } from './ci-affected.mjs';
import { canaryServices, canaryYaml, hpaTarget } from './lib/k8s-canary.mjs';
import { CALL_MAP, POLICY_FILE, loadCallMap, networkPolicies } from './lib/service-calls.mjs';
import {
  DEV_CONF,
  K8S_CONF,
  loadCatalogue,
  natsConf,
  natsUsers,
  secretsExample,
} from './lib/nats-auth.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE_FILE = path.join(root, 'deploy/k8s/releases/prod.json');
const checkOnly = process.argv.includes('--check');

// Scanner workers (CY14): one Deployment `document-worker-<cc>` and one image `document-worker-<cc>` per country, each
// with that country's OCR languages only. Adding a country: add its code here, copy
// base/apps/document-service/worker-bg.yaml to worker-<cc>.yaml (name, labels, image, SCAN_COUNTRY), list it in that
// folder's kustomization, add a `worker-<cc>` stage to services/document-service/Dockerfile and the name to
// scripts/docker-build-all.sh. `checkScanWorkers` (the unit test) fails when one of the pieces is missing.
export const SCAN_COUNTRIES = ['BG'];
export const scanWorker = (cc) => `document-worker-${cc.toLowerCase()}`;
export const SCAN_WORKERS = SCAN_COUNTRIES.map(scanWorker);

/** A repository file with LF line ends, or '' when it does not exist. */
function readText(rootDir, f) {
  const file = path.join(rootDir, f);
  return existsSync(file) ? readFileSync(file, 'utf8').replaceAll('\r\n', '\n') : '';
}

/** Problems with the per-country worker pieces of the repository (empty when consistent). */
export function checkScanWorkers(rootDir = root) {
  const problems = [];
  const kustomization = readText(
    rootDir,
    'deploy/k8s/base/apps/document-service/kustomization.yaml',
  );
  const dockerfile = readText(rootDir, 'services/document-service/Dockerfile');
  const build = readText(rootDir, 'scripts/docker-build-all.sh');
  for (const cc of SCAN_COUNTRIES) {
    const name = scanWorker(cc);
    const file = `deploy/k8s/base/apps/document-service/worker-${cc.toLowerCase()}.yaml`;
    const manifest = readText(rootDir, file);
    if (!manifest) problems.push(`${file} is missing`);
    else {
      if (!manifest.includes(`name: ${name}\n`))
        problems.push(`${file}: Deployment is not named ${name}`);
      if (!manifest.includes(`name: SCAN_COUNTRY, value: ${cc}`))
        problems.push(`${file}: SCAN_COUNTRY is not ${cc}`);
      if (!manifest.includes(`taxfiller/${name}:dev`))
        problems.push(`${file}: image is not taxfiller/${name}`);
    }
    if (!kustomization.includes(`worker-${cc.toLowerCase()}.yaml`))
      problems.push(`kustomization lacks worker-${cc.toLowerCase()}.yaml`);
    if (!new RegExp(`AS worker-${cc.toLowerCase()}\\b`).test(dockerfile))
      problems.push(`Dockerfile has no stage worker-${cc.toLowerCase()}`);
    if (!build.includes(name)) problems.push(`docker-build-all.sh does not know ${name}`);
  }
  return problems;
}

// Images the base manifests name as localhost:5000/taxfiller/<service>:dev.
const IMAGE_SERVICES = [
  'identity-service',
  'tax-engine',
  'filing-service',
  'submission-service',
  'document-service',
  ...SCAN_WORKERS,
  'notification-service',
  'bff',
  'client',
  'admin-web',
  'admin-service',
  'audit-service',
  'practice-service',
  'work-service',
  'conversation-service',
  'compliance-service',
  'accounting-service',
  'billing-service',
  'insights-service',
];
const DIGEST = /^sha256:[0-9a-f]{64}$/;

const DEPLOYMENTS = {
  'identity-service': 0,
  'tax-engine': 0,
  'filing-service': 1,
  'submission-service': 1,
  'document-service': 1,
  ...Object.fromEntries(SCAN_WORKERS.map((n) => [n, 1])),
  'notification-service': 1,
  'practice-service': 1,
  'work-service': 1,
  'conversation-service': 1,
  'compliance-service': 1,
  'accounting-service': 1,
  'insights-service': 1,
  'billing-service': 1,
  'admin-service': 1,
  'audit-service': 1,
  bff: 2,
  client: 2,
  'admin-web': 2,
  kong: 3,
};

// Source addresses ingress-nginx may accept on the admin host (annotation allowlist-source-range).
// The admin host is reached from Windows through the WSL port forward; ingress-nginx then sees the
// address of the svclb pod (10.42.0.0/16, the pod network) and, from inside the VM, 127.0.0.0/8 or
// the VM's own 172.16.0.0/12 address. Narrow this list when the cluster gets a real ingress address
// (office or VPN ranges). Only environments with `adminAllow` get the annotation.
const ADMIN_ALLOW = ['127.0.0.0/8', '10.42.0.0/16', '172.16.0.0/12'];
const adminHost = (env) => `admin.${env.host}`;
// Browser uploads: SeaweedFS S3 behind ingress-nginx on this host (base/data/s3-ingress.yaml).
const s3Host = (env) => `s3.${env.host}`;
export const ENVS = {
  dev: {
    host: 'dev.taxfiller.localhost',
    replicas: 1,
    priority: 'taxfiller-dev',
    psa: { enforce: 'baseline', warn: 'restricted', audit: 'restricted' },
    policyMode: 'Audit',
    quota: { cpu: '2', memory: '4Gi', limitMemory: '12Gi', pods: 24 },
    healthDataConsent: true, // V34: consent.health_data on in filing-service (HEALTH_DATA_CONSENT_FLAGS)
    sealedSecrets: false, // S13: true lists apps/ and data/sealed-secrets.yaml (sealedSecretsParts; runbook 5.6)
  },
  staging: {
    host: 'staging.taxfiller.localhost',
    replicas: 1,
    priority: 'taxfiller-staging',
    psa: { enforce: 'restricted', warn: 'restricted', audit: 'restricted' },
    policyMode: 'Enforce',
    quota: { cpu: '2', memory: '4Gi', limitMemory: '12Gi', pods: 24 },
    mailCheck: true, // U14: suspended weekly CronJob, staging only
    healthDataConsent: false, // V34: set true to switch consent.health_data on here (owner's decision; plus the client flag)
    sealedSecrets: false, // S13: true lists apps/ and data/sealed-secrets.yaml (sealedSecretsParts; runbook 5.6)
  },
  prod: {
    // taxfiller.localhost is still served by overlays/local-vm; prod takes it over when that is retired.
    host: 'prod.taxfiller.localhost',
    replicas: 2,
    priority: 'taxfiller-prod',
    psa: { enforce: 'restricted', warn: 'restricted', audit: 'restricted' },
    policyMode: 'Enforce',
    quota: { cpu: '4', memory: '8Gi', limitMemory: '22Gi', pods: 50 },
    ha: true,
    // OP05: services released as a canary by Argo Rollouts (needs the controller: scripts/vm-k8s-rollouts.sh, runbook 11).
    // Empty = every service is a plain Deployment. Only profiled stateless services are accepted (scripts/lib/k8s-canary.mjs).
    canary: [],
    canaryPrometheus: false, // add the Prometheus analysis; only after the monitoring stack (Y12) and BFF metrics exist
    // OP01: the BFF may report unexpected errors to GlitchTip (deploy/platform/glitchtip, runbook 6.8). true only adds the
    // optional Secret key below to the BFF; reports still need that key in app-secrets.env and the flag ops.error_reporting.
    errorTracking: false,
    // OP03: product analytics with the self-hosted Umami (deploy/platform/umami). true hands the BFF (the sender of
    // POST /api/analytics/view) and admin-service (the reader) the in-cluster address and the optional Secret keys below;
    // nothing is sent or read without them and the flag ops.product_analytics. Refused where admin-service is not
    // deployed by the overlays (analyticsPatch).
    analytics: false,
    adminAllow: ADMIN_ALLOW,
    healthDataConsent: false, // V34: set true to switch consent.health_data on here (owner's decision; plus the client flag)
    // Flags this environment turns on per service, on top of its base ConfigMap (envFlagPatch). V16: the e-mail 14 days
    // before a material new version of the terms or the privacy notice applies (ЗЗП чл. 147б; legal review TOS2).
    flags: { 'identity-service': ['email.terms_changed'] },
    // Y09: `cnpg: { cutover: false, retireOldPostgres: false }` adds the CloudNativePG cluster `pg` (base/data-cnpg) next to
    // the old `postgres` StatefulSet; `cutover: true` then points the database URLs at pg-rw (runbook, section 7) and
    // `retireOldPostgres: true` later drops the old StatefulSet, Service and init ConfigMap. Off: the owner decided on
    // 2026-12-21 that prod keeps the plain PostgreSQL until CloudNativePG and its backup plugin are installed in the VM
    // (Argo CD refused the whole data Application while their CRDs were missing).
    cnpg: null,
    // S13: true lists apps/ and data/sealed-secrets.yaml (made by scripts/vm-k8s-seal-secrets.sh) instead of relying on the
    // hand-applied Secrets; only after the controller runs and the files are committed (runbook 5.6, sealedSecretsParts).
    sealedSecrets: false,
    // the cluster adds two instances (384 Mi requested, 768 Mi limit each), their volumes and a backup-bucket Job
    dataQuota: {
      cpu: '2',
      memory: '3Gi',
      limitMemory: '8Gi',
      pods: 16,
      storage: '28Gi',
      claims: 10,
    },
  },
};
// V34: consent.health_data, server side. An environment with `healthDataConsent: true` gets it in filing-service's
// FILING_FLAGS_ENABLED; the client flag of the same name is not a deploy setting (admin-service, deploy/README.md).
export const HEALTH_DATA_CONSENT_FLAGS = { 'filing-service': ['consent.health_data'] };
/** The flags an environment turns on per service: its `flags` plus the health-data consent where `healthDataConsent` is true. */
export function envFlagMap(env) {
  const merged = {};
  for (const [service, flags] of Object.entries(env.flags ?? {})) merged[service] = [...flags];
  if (env.healthDataConsent) {
    for (const [service, flags] of Object.entries(HEALTH_DATA_CONSENT_FLAGS)) {
      merged[service] = [...new Set([...(merged[service] ?? []), ...flags])];
    }
  }
  return merged;
}
// ClamAV (P08) needs 1 GiB of requests and 1.5 GiB of limit on its own (signatures in memory).
const DATA_QUOTA = {
  cpu: '1',
  memory: '2Gi',
  limitMemory: '5Gi',
  pods: 12,
  storage: '12Gi',
  claims: 8,
};
const DATA_MAX_CONTAINER_MEMORY = '2Gi';
// Flags document-service turns on in every generated environment (P08: the malware scan of uploads).
const DOCUMENT_FLAGS = 'document.malware_scan';

const header = (name) =>
  `# Generated by scripts/k8s-gen-overlays.mjs for environment "${name}". Do not edit.\n`;

const json = (v) => JSON.stringify(v, null, 2).replace(/^/gm, '      ');
const replaceOp = (p, value) => ({ op: 'replace', path: p, value });

function jsonPatch(target, ops) {
  const t = Object.entries(target)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');
  return `  - target: { ${t} }\n    patch: |-\n${json(ops)}\n`;
}

function smPatch(kind, body) {
  const text = JSON.stringify({ apiVersion: 'v1', kind, metadata: { name: 'x' }, ...body });
  return `  - target: { kind: ${kind} }\n    patch: |-\n      ${text}\n`;
}

function annotate(kind, name, wave, extra = {}) {
  const meta = { name, annotations: { 'argocd.argoproj.io/sync-wave': String(wave), ...extra } };
  const doc = { apiVersion: kind === 'Deployment' ? 'apps/v1' : 'v1', kind, metadata: meta };
  return `  - target: { kind: ${kind}, name: ${name} }\n    patch: |-\n      ${JSON.stringify(doc)}\n`;
}

/**
 * A Job that Argo CD deletes and creates again on every sync, in the given wave. A plain Job cannot be patched once its
 * template changes (immutable spec), which failed the staging data sync; a hook avoids that.
 */
const SYNC_HOOK = {
  'argocd.argoproj.io/hook': 'Sync',
  'argocd.argoproj.io/hook-delete-policy': 'BeforeHookCreation',
};
function hookJob(name, wave) {
  return annotate('Job', name, wave, SYNC_HOOK);
}

/**
 * The database roles and databases of every service on a data volume that already exists. The postgres image runs
 * postgres-init only on an empty volume, so a service added later (tax-engine's engine_svc, the firm services) had no
 * role in the Argo CD environments; local-vm runs the same script from scripts/vm-k8s-apps.sh. Idempotent: existing
 * roles keep their password. Runs after PostgreSQL is ready (wave 1, a Sync hook), with a policy that lets it in.
 */
export function postgresRolesYaml(name) {
  return `${header(name)}apiVersion: batch/v1
kind: Job
metadata:
  name: postgres-roles
  annotations:
    argocd.argoproj.io/sync-wave: '1'
    argocd.argoproj.io/hook: Sync
    argocd.argoproj.io/hook-delete-policy: BeforeHookCreation
spec:
  backoffLimit: 6
  template:
    metadata:
      labels: { app: postgres-roles }
    spec:
      restartPolicy: OnFailure
      securityContext:
        runAsNonRoot: true
        runAsUser: 70
        runAsGroup: 70
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: roles
          image: postgres:16-alpine
          command:
            - sh
            - -c
            - >-
              for i in $(seq 1 60); do pg_isready -q && break; sleep 2; done;
              sh /init/01-service-databases.sh
          env:
            - { name: PGHOST, value: postgres }
            - { name: HOME, value: /tmp }
            - name: POSTGRES_USER
              valueFrom: { secretKeyRef: { name: data-credentials, key: POSTGRES_SUPERUSER } }
            - name: PGPASSWORD
              valueFrom: { secretKeyRef: { name: data-credentials, key: POSTGRES_SUPERPASS } }
            - name: SERVICE_DB_PASSWORD
              valueFrom: { secretKeyRef: { name: data-credentials, key: SERVICE_DB_PASSWORD } }
          resources:
            requests: { cpu: 10m, memory: 32Mi }
            limits: { cpu: 200m, memory: 128Mi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: [ALL] }
          volumeMounts:
            - { name: init, mountPath: /init, readOnly: true }
            - { name: tmp, mountPath: /tmp }
      volumes:
        - name: init
          configMap: { name: postgres-init, defaultMode: 0555 }
        - name: tmp
          emptyDir: {}
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-postgres-roles-job
spec:
  podSelector:
    matchLabels: { app: postgres }
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector:
            matchLabels: { app: postgres-roles }
      ports:
        - { protocol: TCP, port: 5432 }
`;
}

/**
 * Host of the PostgreSQL the services of an environment use: the single `postgres` StatefulSet, or (Y09, prod, after the
 * cutover flag is set) the read-write Service `pg-rw` of the CloudNativePG cluster in the same data namespace.
 */
export function pgHost(env, data) {
  return env.cnpg?.cutover ? `pg-rw.${data}.svc` : `postgres.${data}.svc`;
}

/** JDBC URL of database n on the PostgreSQL host `host`. */
function jdbcUrl(host, n) {
  return `jdbc:postgresql://${host}:5432/${n}`;
}

/** The ConfigMap patch of one firm service: its database URL first, then the shared and own operations. */
function firmPatch(name, db, ops, host) {
  const own = replaceOp(`/data/${name.toUpperCase()}_DB_URL`, jdbcUrl(host, db));
  return jsonPatch({ kind: 'ConfigMap', name: `${name}-service-config` }, [own, ...ops]);
}

function firmUrl(app, name, port) {
  return `http://${name}-service.${app}.svc:${port}`;
}

/** Config patches of the seven firm services (AX06 to AX12, TX09): database, NATS, identity keys and the hops between them. */
function firmConfigPatches(app, data, common, pg, webUrl) {
  return [
    firmPatch(
      'practice',
      'practice',
      [
        ...common,
        replaceOp('/data/PRACTICE_IDENTITY_URL', firmUrl(app, 'identity', 8081)),
        replaceOp('/data/PRACTICE_TOKEN_URI', `${firmUrl(app, 'identity', 8081)}/oauth2/token`),
      ],
      pg,
    ),
    firmPatch(
      'work',
      'work',
      [
        ...common,
        replaceOp('/data/TAX_ENGINE_URL', `http://tax-engine.${app}.svc:8083`),
        replaceOp('/data/FILING_URL', firmUrl(app, 'filing', 8084)),
        replaceOp('/data/WORK_WEB_BASE', webUrl),
        replaceOp('/data/WORK_PRACTICE_URL', firmUrl(app, 'practice', 8091)),
        replaceOp('/data/WORK_TOKEN_URL', `${firmUrl(app, 'identity', 8081)}/oauth2/token`),
      ],
      pg,
    ),
    firmPatch(
      'conversation',
      'conversation',
      [
        ...common,
        replaceOp(
          '/data/CONVERSATION_COMMENT_RECORDS',
          [
            `work:job=${firmUrl(app, 'work', 8092)}/v1/jobs`,
            `work:task=${firmUrl(app, 'work', 8092)}/v1/tasks`,
            `practice:client=${firmUrl(app, 'practice', 8091)}/v1/clients`,
            `practice:entity=${firmUrl(app, 'practice', 8091)}/v1/entities`,
          ].join(','),
        ),
        replaceOp('/data/CONVERSATION_SMTP_HOST', `mailpit.${data}.svc`),
        replaceOp('/data/CONVERSATION_PRACTICE_URL', firmUrl(app, 'practice', 8091)),
        replaceOp('/data/CONVERSATION_TOKEN_URI', `${firmUrl(app, 'identity', 8081)}/oauth2/token`),
        replaceOp('/data/CONVERSATION_DOCUMENTS_URL', firmUrl(app, 'document', 8085)),
      ],
      pg,
    ),
    firmPatch('compliance', 'compliance', common, pg),
    firmPatch(
      'accounting',
      'accounting',
      [
        ...common,
        replaceOp('/data/ACCOUNTING_PRACTICE_URL', firmUrl(app, 'practice', 8091)),
        replaceOp('/data/TAX_ENGINE_URL', `http://tax-engine.${app}.svc:8083`),
      ],
      pg,
    ),
    firmPatch(
      'insights',
      'insights',
      [
        ...common,
        replaceOp('/data/INSIGHTS_BILLING_URL', firmUrl(app, 'billing', 8096)),
        replaceOp('/data/INSIGHTS_WORK_URL', firmUrl(app, 'work', 8092)),
      ],
      pg,
    ),
    firmPatch(
      'billing',
      'billing',
      [
        ...common,
        replaceOp('/data/BILLING_IDENTITY_URL', firmUrl(app, 'identity', 8081)),
        replaceOp('/data/BILLING_PLAN_RETURN_URL', `${webUrl}/account`),
        replaceOp('/data/BILLING_PRACTICE_URL', firmUrl(app, 'practice', 8091)),
        replaceOp('/data/BILLING_DOCUMENT_URL', firmUrl(app, 'document', 8085)),
      ],
      pg,
    ),
  ].join('');
}

/** The patches of the BFF's own config map and deployment. */
function bffPatches(env, app, data, issuer, identity) {
  const url = `https://${env.host}`;
  return [
    jsonPatch({ kind: 'ConfigMap', name: 'bff-config' }, [
      replaceOp('/data/PUBLIC_URL', url),
      replaceOp('/data/APP_URL', url),
      issuer,
      replaceOp('/data/IDENTITY_INTERNAL_URL', identity),
      replaceOp('/data/FILING_URL', `http://filing-service.${app}.svc:8084`),
      replaceOp('/data/TAX_ENGINE_URL', `http://tax-engine.${app}.svc:8083`),
      replaceOp('/data/ADMIN_URL', `http://admin-service.${app}.svc:8087`),
      replaceOp('/data/AUDIT_URL', `http://audit-service.${app}.svc:8090`),
      replaceOp('/data/SUBMISSION_URL', `http://submission-service.${app}.svc:8089`),
      replaceOp('/data/DOCUMENT_URL', `http://document-service.${app}.svc:8085`),
      replaceOp('/data/NOTIFICATION_URL', `http://notification-service.${app}.svc:8086`),
      replaceOp('/data/PRACTICE_URL', `http://practice-service.${app}.svc:8091`),
      replaceOp('/data/WORK_URL', `http://work-service.${app}.svc:8092`),
      replaceOp('/data/CONVERSATION_URL', `http://conversation-service.${app}.svc:8093`),
      replaceOp('/data/COMPLIANCE_URL', `http://compliance-service.${app}.svc:8094`),
      replaceOp('/data/INSIGHTS_URL', `http://insights-service.${app}.svc:8095`),
      replaceOp('/data/BILLING_URL', `http://billing-service.${app}.svc:8096`),
      replaceOp('/data/ACCOUNTING_URL', `http://accounting-service.${app}.svc:8097`),
      replaceOp('/data/NATS_URL', `nats://nats.${data}.svc:4222`),
      replaceOp('/data/ADMIN_APP_ORIGIN', `https://${adminHost(env)}`),
    ]),
    jsonPatch({ kind: 'Deployment', name: 'bff' }, [
      replaceOp(
        '/spec/template/spec/containers/0/env/1/value',
        `redis://:$(REDIS_PASSWORD)@redis.${data}.svc:6379`,
      ),
    ]),
  ];
}

/** The patches of the three ingresses (app, events, admin). */
function ingressPatches(env) {
  return [
    jsonPatch({ kind: 'Ingress', name: 'taxfiller' }, [
      replaceOp('/spec/tls/0/hosts/0', env.host),
      replaceOp('/spec/rules/0/host', env.host),
    ]),
    jsonPatch({ kind: 'Ingress', name: 'taxfiller-events' }, [
      replaceOp('/spec/tls/0/hosts/0', env.host),
      replaceOp('/spec/rules/0/host', env.host),
    ]),
    jsonPatch({ kind: 'Ingress', name: 'taxfiller-admin' }, [
      replaceOp('/spec/tls/0/hosts/0', adminHost(env)),
      replaceOp('/spec/rules/0/host', adminHost(env)),
      ...(env.adminAllow
        ? [
            {
              op: 'add',
              path: '/metadata/annotations/nginx.ingress.kubernetes.io~1allowlist-source-range',
              value: env.adminAllow.join(','),
            },
          ]
        : []),
    ]),
  ];
}

function configPatches(env, app, data) {
  const pg = pgHost(env, data);
  const url = `https://${env.host}`;
  const identity = `http://identity-service.${app}.svc:8081`;
  const issuer = replaceOp('/data/IDENTITY_ISSUER', url);
  const jwks = replaceOp('/data/IDENTITY_JWKS_URI', `${identity}/oauth2/jwks`);
  const nats = replaceOp('/data/NATS_URL', `nats://nats.${data}.svc:4222`);
  const common = [issuer, jwks, nats];
  return [
    ...bffPatches(env, app, data, issuer, identity),
    jsonPatch({ kind: 'ConfigMap', name: 'filing-service-config' }, [
      issuer,
      jwks,
      replaceOp('/data/FILING_DB_URL', jdbcUrl(pg, 'filing')),
      replaceOp('/data/TAX_ENGINE_URL', `http://tax-engine.${app}.svc:8083`),
      replaceOp('/data/BILLING_URL', `http://billing-service.${app}.svc:8096`),
      replaceOp('/data/FILING_IDENTITY_URL', `http://identity-service.${app}.svc:8081`),
      replaceOp('/data/TAXFILLER_FILING_NATSURL', `nats://nats.${data}.svc:4222`),
    ]),
    jsonPatch({ kind: 'ConfigMap', name: 'submission-service-config' }, [
      issuer,
      jwks,
      replaceOp('/data/SUBMISSION_DB_URL', jdbcUrl(pg, 'submission')),
      replaceOp('/data/FILING_URL', `http://filing-service.${app}.svc:8084`),
      replaceOp('/data/NATS_URL', `nats://nats.${data}.svc:4222`),
    ]),
    jsonPatch({ kind: 'ConfigMap', name: 'document-service-config' }, [
      issuer,
      jwks,
      replaceOp('/data/S3_ENDPOINT', `http://seaweedfs.${data}.svc:8333`),
      replaceOp('/data/S3_PUBLIC_ENDPOINT', `https://${s3Host(env)}`),
      replaceOp('/data/NATS_URL', `nats://nats.${data}.svc:4222`),
      // P08: every upload is scanned by the ClamAV of the data namespace (base/data/clamav.yaml)
      replaceOp('/data/CLAMD_HOST', `clamav.${data}.svc`),
      // the flag snapshot (API and scan workers): fetched only with the optional DOCUMENT_SERVICE_CLIENT_SECRET as well
      replaceOp('/data/ADMIN_URL', `http://admin-service.${app}.svc:8087`),
      replaceOp('/data/FLAGS_TOKEN_URL', `${identity}/oauth2/token`),
      { op: 'add', path: '/data/DOCUMENT_FLAGS_ENABLED', value: DOCUMENT_FLAGS },
    ]),
    ...['document-service', ...SCAN_WORKERS].map((n) =>
      jsonPatch({ kind: 'Deployment', name: n }, [
        replaceOp(
          '/spec/template/spec/containers/0/env/1/value',
          `host=${pg} port=5432 dbname=document user=document_svc password=$(DB_PASSWORD)`,
        ),
      ]),
    ),
    // MAIL_PLACEHOLDER: no real mail provider is chosen yet, so every environment sends through the Mailpit of its
    // data namespace (as identity does). When one is chosen: set MAIL_HOST and MAIL_PORT here, add its
    // credentials, and open the notification-service-egress policy for the provider's address.
    jsonPatch({ kind: 'ConfigMap', name: 'notification-service-config' }, [
      issuer,
      jwks,
      replaceOp('/data/NOTIFICATION_IDENTITY_URL', identity),
      replaceOp('/data/NOTIFICATION_DB_URL', jdbcUrl(pg, 'notification')),
      replaceOp('/data/NATS_URL', `nats://nats.${data}.svc:4222`),
      replaceOp('/data/MAIL_HOST', `mailpit.${data}.svc`),
      replaceOp('/data/MAIL_FROM', `Tax Filler <no-reply@${env.host}>`),
      replaceOp('/data/NOTIFICATION_LINK_HOSTS', `${env.host},${adminHost(env)}`),
      replaceOp('/data/NOTIFICATION_WEB_BASE', url),
      replaceOp('/data/NOTIFICATION_PUBLIC_BASE_URL', url),
    ]),
    jsonPatch({ kind: 'ConfigMap', name: 'identity-service-config' }, [
      issuer,
      replaceOp('/data/PUBLIC_BASE_URL', url),
      replaceOp('/data/IDENTITY_DB_URL', jdbcUrl(pg, 'identity')),
      replaceOp('/data/NATS_URL', `nats://nats.${data}.svc:4222`),
      replaceOp(
        '/data/TAXFILLER_IDENTITY_CLIENTS_BFF_REDIRECTURIS_0',
        `${url}/api/v1/auth/callback`,
      ),
      replaceOp('/data/ADMIN_REDIRECT_URI', `https://${adminHost(env)}/api/admin/auth/callback`),
    ]),
    jsonPatch({ kind: 'ConfigMap', name: 'tax-engine-config' }, [
      issuer,
      jwks,
      replaceOp('/data/ENGINE_DB_URL', jdbcUrl(pg, 'engine')),
      replaceOp('/data/NATS_URL', `nats://nats.${data}.svc:4222`),
      replaceOp('/data/S3_ENDPOINT', `http://seaweedfs.${data}.svc:8333`),
    ]),
    ...firmConfigPatches(app, data, common, pg, url),
    // the flag snapshot and the staff panel's data; "who saw my data" and the decision log
    firmPatch('admin', 'admin', common, pg),
    firmPatch('audit', 'audit', common, pg),
    ...ingressPatches(env),
  ].join('');
}

const quotaYaml = (q, extra = () => '') => `${'apiVersion: v1'}
kind: ResourceQuota
metadata:
  name: quota
  annotations: { argocd.argoproj.io/sync-wave: '-1' }
spec:
  hard:
    pods: '${q.pods}'
    requests.cpu: '${q.cpu}'
    requests.memory: ${q.memory}
    limits.memory: ${q.limitMemory}
${extra(q)}`;

const limitRangeYaml = (maxMemory) => `apiVersion: v1
kind: LimitRange
metadata:
  name: defaults
  annotations: { argocd.argoproj.io/sync-wave: '-1' }
spec:
  limits:
    - type: Container
      defaultRequest: { cpu: 50m, memory: 64Mi }
      default: { memory: 256Mi }
      max: { memory: ${maxMemory} }
`;

function namespaceYaml(name, env, kind) {
  const p = env.psa;
  return `apiVersion: v1
kind: Namespace
metadata:
  name: ${name}
  annotations: { argocd.argoproj.io/sync-wave: '-2' }
  labels:
    taxfiller.io/env: ${env.name}
    taxfiller.io/tier: ${kind}
    pod-security.kubernetes.io/enforce: ${p.enforce}
    pod-security.kubernetes.io/warn: ${p.warn}
    pod-security.kubernetes.io/audit: ${p.audit}
`;
}

const certificateYaml = (
  env,
) => `# TLS for ${env.host} and ${adminHost(env)}, signed by the shared local CA (ClusterIssuer taxfiller-ca, owned by overlays/local-vm).
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: taxfiller-tls
  annotations: { argocd.argoproj.io/sync-wave: '-1' }
spec:
  secretName: taxfiller-tls
  commonName: ${env.host}
  dnsNames: [${env.host}, ${adminHost(env)}]
  duration: 8760h
  privateKey: { algorithm: ECDSA, size: 256 }
  issuerRef: { name: taxfiller-ca, kind: ClusterIssuer }
`;

/** Digests of the released images (service -> sha256:...), or null when there is no release file. */
export function loadReleaseDigests(file = RELEASE_FILE) {
  if (!existsSync(file)) return null;
  const map = JSON.parse(readFileSync(file, 'utf8'));
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    throw new Error(`${file}: expected an object mapping service to digest`);
  }
  for (const [svc, digest] of Object.entries(map)) {
    if (!IMAGE_SERVICES.includes(svc)) throw new Error(`${file}: unknown service "${svc}"`);
    if (typeof digest !== 'string' || !DIGEST.test(digest)) {
      throw new Error(`${file}: ${svc} needs a digest of the form sha256:<64 hex characters>`);
    }
  }
  return map;
}

/** Kustomize `images` block that pins each released image by digest, or '' without a release. */
export function imagesBlock(digests) {
  if (!digests) return '';
  const entries = Object.entries(digests).map(
    ([svc, digest]) => `  - name: localhost:5000/taxfiller/${svc}\n    digest: ${digest}\n`,
  );
  return `images:\n${entries.join('')}`;
}

const names = Object.keys(DEPLOYMENTS);
// The scan workers are scaled by queue depth (docscan_scan_pending; KEDA, not installed), not by replica count of the
// environment: one replica each, and no PDB (minAvailable 1 would block a node drain) or HPA (CPU is not their load
// signal).
const SINGLE = new Set(SCAN_WORKERS);
const scaled = names.filter((n) => !SINGLE.has(n));

const pdbYaml = () =>
  scaled
    .map(
      (n) => `apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: ${n}
  annotations: { argocd.argoproj.io/sync-wave: '5' }
spec:
  minAvailable: 1
  selector:
    matchLabels: { app: ${n} }
`,
    )
    .join('---\n');

const hpaYaml = (env) =>
  scaled
    .map(
      (n) => `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: ${n}
  # after the Deployments: an HPA whose target does not exist yet is Degraded and would fail the wave
  annotations: { argocd.argoproj.io/sync-wave: '5' }
spec:
  scaleTargetRef: { apiVersion: ${hpaTarget(env, n).apiVersion}, kind: ${hpaTarget(env, n).kind}, name: ${n} }
  minReplicas: 2
  maxReplicas: 3
  metrics:
    - type: Resource
      resource: { name: cpu, target: { type: Utilization, averageUtilization: 70 } }
`,
    )
    .join('---\n');

const MAIL_CHECK_FILE = 'mail-sandbox-check.yaml';
const CANARY_FILE = 'canary.yaml';

const secret = (key) =>
  `{ secretKeyRef: { name: mail-check-credentials, key: ${key}, optional: true } }`;

/**
 * U14: weekly sandbox check of the e-mail path (scripts/mail-sandbox-check.mjs, docs/operations/email-production.md
 * section 8). Suspended until the owner has created the Secret `mail-check-credentials` and runs
 * `kubectl -n taxfiller-staging patch cronjob mail-sandbox-check -p '{"spec":{"suspend":false}}'`.
 * The image is built from scripts/mail-sandbox-check/Dockerfile; the secret is optional so the manifest applies without it.
 */
export function mailCheckYaml(app) {
  return `apiVersion: batch/v1
kind: CronJob
metadata:
  name: mail-sandbox-check
  namespace: ${app}
  labels: { app: mail-sandbox-check }
spec:
  schedule: '17 5 * * 1' # Mondays 05:17 UTC
  timeZone: Etc/UTC
  suspend: true # the owner sets the secrets, then unsuspends (runbook section 8)
  concurrencyPolicy: Forbid
  startingDeadlineSeconds: 3600
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      backoffLimit: 0
      activeDeadlineSeconds: 900
      template:
        metadata:
          labels: { app: mail-sandbox-check }
        spec:
          restartPolicy: Never
          enableServiceLinks: false
          automountServiceAccountToken: false
          securityContext:
            runAsNonRoot: true
            runAsUser: 10001
            runAsGroup: 10001
            seccompProfile: { type: RuntimeDefault }
          containers:
            - name: mail-sandbox-check
              image: localhost:5000/taxfiller/mail-sandbox-check:dev
              imagePullPolicy: Always
              securityContext:
                allowPrivilegeEscalation: false
                readOnlyRootFilesystem: true
                capabilities: { drop: [ALL] }
              env:
                - { name: MAIL_CHECK_TRIGGER_URL, valueFrom: ${secret('MAIL_CHECK_TRIGGER_URL')} }
                - { name: MAIL_CHECK_TRIGGER_TOKEN, valueFrom: ${secret('MAIL_CHECK_TRIGGER_TOKEN')} }
                - { name: MAIL_CHECK_INBOX_URL, valueFrom: ${secret('MAIL_CHECK_INBOX_URL')} }
                - { name: MAIL_CHECK_INBOX_TOKEN, valueFrom: ${secret('MAIL_CHECK_INBOX_TOKEN')} }
                - { name: MAIL_CHECK_RECIPIENT, valueFrom: ${secret('MAIL_CHECK_RECIPIENT')} }
                - { name: MAIL_CHECK_FROM_DOMAIN, valueFrom: ${secret('MAIL_CHECK_FROM_DOMAIN')} }
              resources:
                requests: { cpu: 10m, memory: 32Mi }
                limits: { cpu: 100m, memory: 64Mi }
`;
}

// OP01: the DSN of the BFF's error reports (GlitchTip) comes only from the optional key BFF_ERROR_TRACKING_DSN of the
// Secret app-credentials, and only in an environment with `errorTracking: true` (none today). Without the key the
// variable stays unset and the BFF starts no reporter. The BFF's egress is not restricted by a NetworkPolicy, so no
// egress rule is needed; the glitchtip namespace admits the BFF pods (deploy/platform/glitchtip/networkpolicy.yaml).
// document-service (OP01d, Python; the API and every document-worker-<cc>) has its own project and key
// DOCUMENT_ERROR_TRACKING_DSN, plus ERROR_TRACKING_ENVIRONMENT (the environment's name). Its worker pods reach GlitchTip
// through the egress rule of document-worker-egress (base/apps/policies/networkpolicy.yaml).
export const ERROR_TRACKING_KEY = 'BFF_ERROR_TRACKING_DSN';
export const DOCUMENT_ERROR_TRACKING_KEY = 'DOCUMENT_ERROR_TRACKING_DSN';
// Kotlin services (OP01c): one GlitchTip project and one key for all of them. The list is derived: every deployed
// service whose build depends on libs/web (directly or through a lib or convention plugin, scripts/ci-affected.mjs).
// `flags` is the variable of its configured flag client (the `*_FLAGS_ENABLED` key of its config.schema.yaml), turned on
// with ops.error_reporting; null where the service has no such variable (it reads its own snapshot) and needs nothing.
export const KOTLIN_ERROR_TRACKING_KEY = 'KOTLIN_ERROR_TRACKING_DSN';
export function kotlinErrorServices(rootDir = root) {
  const projects = kotlinProjects(rootDir);
  const reporting = withDependents([':libs:web'], projects);
  return Object.fromEntries(
    projects
      .filter(
        (p) =>
          reporting.has(p.key) && p.dir.startsWith('services/') && p.dir.slice(9) in DEPLOYMENTS,
      )
      .map((p) => {
        const schemaFile = path.join(rootDir, p.dir, 'config.schema.yaml');
        const schema = existsSync(schemaFile) ? readFileSync(schemaFile, 'utf8') : '';
        return [p.dir.slice(9), /^ {2}(\w+_FLAGS_ENABLED):/m.exec(schema)?.[1] ?? null];
      }),
  );
}
export const KOTLIN_ERROR_SERVICES = kotlinErrorServices();
function dsnVar(key) {
  return {
    name: 'ERROR_TRACKING_DSN',
    valueFrom: { secretKeyRef: { name: 'app-credentials', key, optional: true } },
  };
}
function appendEnv(deployment, vars) {
  return jsonPatch(
    { kind: 'Deployment', name: deployment },
    vars.map((value) => ({ op: 'add', path: '/spec/template/spec/containers/0/env/-', value })),
  );
}
// The flags a service's *_FLAGS_ENABLED variable already holds in its base ConfigMap (a comma-separated list, often empty).
export function baseFlags(service, flagsVar, rootDir = root) {
  const dir = path.join(rootDir, 'deploy/k8s/base/apps', service);
  if (!existsSync(dir)) return [];
  const docs = readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .flatMap((f) => parseAllDocuments(readFileSync(path.join(dir, f), 'utf8')))
    .map((d) => d.toJS() ?? {});
  const map = docs.find((d) => d.kind === 'ConfigMap' && d.metadata?.name === `${service}-config`);
  return String(map?.data?.[flagsVar] ?? '')
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);
}
/** The value of a service's flag variable with error reporting on: what the base sets, the environment's, then ops.error_reporting. */
export function errorFlagsValue(service, flagsVar, rootDir = root, extra = []) {
  return envFlagsValue(service, flagsVar, [...extra, 'ops.error_reporting'], rootDir);
}
/** What the base sets for a service's flag variable, then [extra], once each, comma-separated. */
export function envFlagsValue(service, flagsVar, extra, rootDir = root) {
  return [...new Set([...baseFlags(service, flagsVar, rootDir), ...extra])].join(',');
}
/** The `*_FLAGS_ENABLED` variable of a service's config.schema.yaml, or null when it has none. */
export function flagsVarOf(service, rootDir = root) {
  const schemaFile = path.join(rootDir, 'services', service, 'config.schema.yaml');
  const schema = existsSync(schemaFile) ? readFileSync(schemaFile, 'utf8') : '';
  return /^ {2}(\w+_FLAGS_ENABLED):/m.exec(schema)?.[1] ?? null;
}
// V16: an environment's `flags` (service -> flag keys) go into the service's *_FLAGS_ENABLED, after what the base sets.
// With error tracking on, the Kotlin services' error patch writes that variable already, so it carries them instead.
export function envFlagPatch(env, rootDir = root, errorServices = KOTLIN_ERROR_SERVICES) {
  return Object.entries(envFlagMap(env))
    .filter(([service]) => !(env.errorTracking && errorServices[service]))
    .map(([service, flags]) => {
      const flagsVar = flagsVarOf(service, rootDir);
      if (!flagsVar) throw new Error(`${service}: no *_FLAGS_ENABLED in its config.schema.yaml`);
      return jsonPatch({ kind: 'ConfigMap', name: `${service}-config` }, [
        {
          op: 'add',
          path: `/data/${flagsVar}`,
          value: envFlagsValue(service, flagsVar, flags, rootDir),
        },
      ]);
    })
    .join('');
}
function kotlinErrorPatches(env) {
  return Object.entries(KOTLIN_ERROR_SERVICES).flatMap(([service, flagsVar]) => [
    ...(flagsVar
      ? [
          jsonPatch({ kind: 'ConfigMap', name: `${service}-config` }, [
            {
              op: 'add',
              path: `/data/${flagsVar}`,
              value: errorFlagsValue(service, flagsVar, root, envFlagMap(env)[service] ?? []),
            },
            { op: 'add', path: '/data/TAXFILLER_ENVIRONMENT', value: env.name },
          ]),
        ]
      : []),
    // the label glitchtip/networkpolicy.yaml admits (the pods have no label of their own that all Kotlin services share)
    jsonPatch({ kind: 'Deployment', name: service }, [
      {
        op: 'add',
        path: '/spec/template/metadata/labels/taxfiller.io~1error-reports',
        value: 'true',
      },
    ]),
    appendEnv(service, [
      dsnVar(KOTLIN_ERROR_TRACKING_KEY),
      { name: 'ERROR_TRACKING_ENVIRONMENT', value: env.name },
    ]),
  ]);
}
export function errorTrackingPatch(env) {
  if (!env.errorTracking) return '';
  const documentVars = [
    dsnVar(DOCUMENT_ERROR_TRACKING_KEY),
    { name: 'ERROR_TRACKING_ENVIRONMENT', value: env.name },
  ];
  return [
    appendEnv('bff', [dsnVar(ERROR_TRACKING_KEY)]),
    ...['document-service', ...SCAN_WORKERS].map((n) => appendEnv(n, documentVars)),
    ...kotlinErrorPatches(env),
  ].join('');
}

// OP03: product analytics. The BFF sends page views (POST /api/analytics/view, server-side, no visitor address) and
// admin-service reads aggregates for the Usage screen. Both get Umami's in-cluster Service as UMAMI_URL and the website
// id from the optional keys of the Secret app-credentials (app-secrets.env of the environment); admin-service also its
// view-only account. Without those keys or with the flag ops.product_analytics off neither calls Umami. umami's
// NetworkPolicy admits the pods `app: bff` and `app: admin-service`; the BFF's egress is not restricted.
export const UMAMI_URL = 'http://umami.umami.svc';
export const UMAMI_SECRET_KEYS = {
  UMAMI_WEBSITE_ID: 'UMAMI_WEBSITE_ID',
  UMAMI_USERNAME: 'UMAMI_USERNAME',
  UMAMI_PASSWORD: 'UMAMI_PASSWORD',
};
/** The keys the sender needs: the website id only (it never signs in). */
export const UMAMI_SENDER_KEYS = { UMAMI_WEBSITE_ID: 'UMAMI_WEBSITE_ID' };
export const ANALYTICS_READER = 'admin-service';
export const ANALYTICS_SENDER = 'bff';
function secretVars(keys) {
  return Object.entries(keys).map(([name, key]) => ({
    name,
    valueFrom: { secretKeyRef: { name: 'app-credentials', key, optional: true } },
  }));
}
/** The address and optional Secret keys for one workload of the analytics (`app`: its Deployment and ConfigMap prefix). */
function umamiPatch(app, keys) {
  return [
    jsonPatch({ kind: 'ConfigMap', name: `${app}-config` }, [
      { op: 'add', path: '/data/UMAMI_URL', value: UMAMI_URL },
    ]),
    appendEnv(app, secretVars(keys)),
  ].join('');
}
/** The sender's part (the BFF): '' when off. Needs nothing but the BFF, which every environment deploys. */
export function analyticsSenderPatch(env) {
  return env.analytics ? umamiPatch(ANALYTICS_SENDER, UMAMI_SENDER_KEYS) : '';
}
/**
 * The reader's part (admin-service): '' when off. Applied where admin-service is in `deployed` (the Deployments the
 * overlays build); otherwise refused, unless `env.analyticsReaderOptional` (the render preview) skips it.
 */
export function analyticsReaderPatch(env, deployed = DEPLOYMENTS) {
  if (!env.analytics) return '';
  if (!(ANALYTICS_READER in deployed)) {
    if (env.analyticsReaderOptional) return '';
    throw new Error(
      `${env.name}: analytics: true needs ${ANALYTICS_READER} deployed: its folder is in base/apps but it is not listed in ` +
        'base/apps/kustomization.yaml nor in DEPLOYMENTS of this generator; list it in both first (deploy/platform/umami/README.md); keep it false until then',
    );
  }
  return umamiPatch(ANALYTICS_READER, UMAMI_SECRET_KEYS);
}
/** The patches for an environment with `analytics: true` ('' when off); `deployed`: the Deployments of the base. */
export function analyticsPatch(env, deployed = DEPLOYMENTS) {
  if (!env.analytics) return '';
  // the reader first: its refusal keeps the whole switch off until admin-service is deployed
  const reader = analyticsReaderPatch(env, deployed);
  return reader + analyticsSenderPatch(env);
}

// S13: an environment with `sealedSecrets: true` (none today; false or absent = off) lists the SealedSecrets that
// scripts/vm-k8s-seal-secrets.sh writes into apps/ and data/ (deploy/platform/sealed-secrets/README.md). The files must
// exist before the switch (kustomize fails without them), and the controller must run before Argo CD syncs them.
export const SEALED_FILE = 'sealed-secrets.yaml';

/** The resource line and the wave patch (-1: before every Deployment) for the SealedSecrets, or empty strings when off. */
export function sealedSecretsParts(env) {
  if (!env.sealedSecrets) return { resource: '', patch: '' };
  const patch = smPatch('SealedSecret', {
    metadata: { name: 'x', annotations: { 'argocd.argoproj.io/sync-wave': '-1' } },
  }).replace('"apiVersion":"v1"', '"apiVersion":"bitnami.com/v1alpha1"');
  return { resource: `  - ${SEALED_FILE}\n`, patch };
}

function appsKustomization(env, app, data) {
  const extra = [
    ...(env.ha ? ['pdb.yaml', 'hpa.yaml'] : []),
    ...(canaryServices(env, names).length ? [CANARY_FILE] : []),
    ...(env.mailCheck ? [MAIL_CHECK_FILE] : []),
    ...(env.sealedSecrets ? [SEALED_FILE] : []),
  ];
  const files = ['namespace.yaml', 'certificate.yaml', 'quota.yaml', 'limitrange.yaml', ...extra];
  const waves = names.map((n) => annotate('Deployment', n, DEPLOYMENTS[n])).join('');
  const priority = smPatch('Deployment', {
    spec: { template: { spec: { priorityClassName: env.priority } } },
  });
  return `${header(env.name)}apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: ${app}
resources:
  - ../../../base/apps
${files.map((f) => `  - ${f}`).join('\n')}
labels:
  - pairs: { taxfiller.io/env: ${env.name} }
${imagesBlock(env.digests)}replicas:
${names.map((n) => `  - { name: ${n}, count: ${SINGLE.has(n) ? 1 : env.replicas} }`).join('\n')}
configMapGenerator:
  - name: kong-declarative-config
    behavior: replace
    files: [kong.yml]
patches:
${configPatches(env, app, data)}${envFlagPatch(env)}${errorTrackingPatch(env)}${analyticsPatch(env)}${priority}${waves}${sealedSecretsParts(env).patch}${annotate('Ingress', 'taxfiller', 4)}${annotate('Ingress', 'taxfiller-events', 4)}${annotate('Ingress', 'taxfiller-admin', 4)}`;
}

/** Resources and patches for the CloudNativePG cluster of an environment (Y09), or empty strings without `env.cnpg`. */
export function cnpgDataParts(env) {
  if (!env.cnpg) return { resources: '', patches: '' };
  const patches = [
    smPatch('Cluster', { spec: { priorityClassName: env.priority } }).replace(
      '"apiVersion":"v1"',
      '"apiVersion":"postgresql.cnpg.io/v1"',
    ),
  ];
  if (env.cnpg.retireOldPostgres) {
    for (const [kind, apiVersion, name] of [
      ['StatefulSet', 'apps/v1', 'postgres'],
      ['Service', 'v1', 'postgres'],
      ['ConfigMap', 'v1', 'postgres-init'],
    ]) {
      const doc = { apiVersion, kind, metadata: { name }, $patch: 'delete' };
      patches.push(
        `  - target: { kind: ${kind}, name: ${name} }\n    patch: |-\n      ${JSON.stringify(doc)}\n`,
      );
    }
  }
  return { resources: '  - ../../../base/data-cnpg\n', patches: patches.join('') };
}

function dataKustomization(env, app, data) {
  const priority = ['StatefulSet', 'Deployment', 'Job']
    .map((kind) =>
      smPatch(kind, { spec: { template: { spec: { priorityClassName: env.priority } } } }),
    )
    .join('');
  const ns = replaceOp(
    '/spec/ingress/0/from/0/namespaceSelector/matchLabels/kubernetes.io~1metadata.name',
    app,
  );
  const jobWave = hookJob('seaweedfs-buckets', 1);
  const s3 = s3Host(env);
  const s3Patches = [
    jsonPatch({ kind: 'Ingress', name: 'seaweedfs-s3' }, [
      replaceOp('/spec/tls/0/hosts/0', s3),
      replaceOp('/spec/rules/0/host', s3),
      replaceOp(
        '/metadata/annotations/nginx.ingress.kubernetes.io~1cors-allow-origin',
        `https://${env.host}`,
      ),
    ]),
    jsonPatch({ kind: 'Certificate', name: 'taxfiller-s3-tls' }, [
      replaceOp('/spec/commonName', s3),
      replaceOp('/spec/dnsNames/0', s3),
    ]),
  ].join('');
  const s3Waves =
    annotate('Certificate', 'taxfiller-s3-tls', -1) + annotate('Ingress', 'seaweedfs-s3', 4);
  const cnpg = cnpgDataParts(env);
  const sealed = sealedSecretsParts(env);
  return `${header(env.name)}apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: ${data}
resources:
  - ../../../base/data
${cnpg.resources}  - postgres-roles.yaml
  - namespace.yaml
  - quota.yaml
  - limitrange.yaml
${sealed.resource}labels:
  - pairs: { taxfiller.io/env: ${env.name} }
patches:
${jsonPatch({ kind: 'NetworkPolicy', name: 'allow-from-taxfiller' }, [ns])}${jsonPatch({ kind: 'NetworkPolicy', name: 'allow-document-service-to-clamav' }, [ns])}${priority}${jobWave}${s3Patches}${s3Waves}${cnpg.patches}${sealed.patch}`;
}

export function files(name, env, digests = null) {
  const app = `taxfiller-${name}`;
  const data = `taxfiller-${name}-data`;
  const e = { ...env, name, digests };
  const kongBase = readFileSync(path.join(root, 'deploy/k8s/base/apps/kong/kong.yml'), 'utf8');
  const kong = kongBase
    .replaceAll('.taxfiller-data.svc', `.${data}.svc`)
    .replaceAll('.taxfiller.svc', `.${app}.svc`)
    // the one allowed browser origin (CORS) is the web host of the environment
    .replaceAll("origins: ['https://taxfiller.localhost']", `origins: ['https://${env.host}']`);
  const out = {
    'kustomization.yaml': `${header(name)}apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - data
  - apps
`,
    'secrets.env.example': `# Keys of the data-credentials Secret. scripts/vm-k8s-env-secrets.sh fills every CHANGE_ME with a
# random value into the git-ignored secrets.env. Never commit real values.
POSTGRES_SUPERUSER=postgres
POSTGRES_SUPERPASS=CHANGE_ME
SERVICE_DB_PASSWORD=CHANGE_ME
REDIS_PASSWORD=CHANGE_ME
S3_ACCESS_KEY=CHANGE_ME
S3_SECRET_KEY=CHANGE_ME
`,
    'app-secrets.env.example': `# Keys of the app-credentials Secret (git-ignored copy: app-secrets.env).
BFF_CLIENT_SECRET=CHANGE_ME
ADMIN_CLIENT_SECRET=CHANGE_ME
# client credentials secret of taxfiller-bff-service in identity; the BFF reads it as FLAGS_CLIENT_SECRET
BFF_SERVICE_CLIENT_SECRET=CHANGE_ME
# client credentials secret of taxfiller-notification-service: identity and notification-service read the same key
NOTIFICATION_SERVICE_CLIENT_SECRET=CHANGE_ME
# HMAC key of the one-click unsubscribe link in e-mail (U11): at least 32 random bytes (base64), one per environment, never shared
# between environments (a link from one would unsubscribe in another); notification-service adds no header without it.
# Changing it makes every link already sent invalid (400 invalid_token). Needs NOTIFICATION_PUBLIC_BASE_URL (https://<env host>)
# in the service's configuration and the flag notifications.email_unsubscribe.
NOTIFICATION_UNSUBSCRIBE_SECRET=CHANGE_ME_B64_32
# notification-service device-token encryption (AX11): <key id>:<base64 of 32 bytes>; keep an old id listed until pnpm keys:status shows no value on it
NOTIFICATION_TOKEN_KEYS=k1:CHANGE_ME_B64_32
NOTIFICATION_TOKEN_KEY_ACTIVE=k1
# client credentials secret of taxfiller-filing-service (P06): identity and filing-service read the same key
FILING_SERVICE_CLIENT_SECRET=CHANGE_ME
# client credentials secret of taxfiller-conversation-service (AF14, P06): identity and conversation-service read the same
# key; optional (absent: the client is not registered and inbound mail senders are not matched to client contacts)
CONVERSATION_SERVICE_CLIENT_SECRET=CHANGE_ME
# client credentials secret of taxfiller-document-service (scope flags:read): identity reads it under this name, document-service's
# API and scan workers as FLAGS_CLIENT_SECRET; optional (absent: the client is not registered and document-service does not
# read admin-service's flag snapshot, only DOCUMENT_FLAGS_ENABLED and the registry defaults)
DOCUMENT_SERVICE_CLIENT_SECRET=CHANGE_ME
# client credentials secret of taxfiller-practice-service (AF56, scope signups:read): identity and practice-service read the same
# key; optional (absent: the client is not registered and sign-ups from a firm's public page do not become prospects)
PRACTICE_SERVICE_CLIENT_SECRET=CHANGE_ME
# client credentials secret of taxfiller-work-service (AF58, scope documents:required): identity and work-service read the same
# key; optional (absent: the client is not registered and the return's document requests are not synced from filing)
WORK_SERVICE_CLIENT_SECRET=CHANGE_ME
IDENTITY_MFA_KEY=CHANGE_ME
# identity signing-key encryption (KEK): base64 of 32 bytes; losing or changing it makes the stored signing keys unreadable (see identity-service README)
IDENTITY_SIGNING_KEK=CHANGE_ME_B64_32
# P07, optional: the same two with key ids, for rotation (runbook 5.2): <key id>:<base64 of 32 bytes>,...; once set,
# new values name their key and the two keys above only open older values until the re-seal job moved them
# IDENTITY_MFA_KEYS=m1:CHANGE_ME_B64_32
# IDENTITY_MFA_KEY_ACTIVE=m1
# IDENTITY_SIGNING_KEKS=s1:CHANGE_ME_B64_32
# IDENTITY_SIGNING_KEK_ACTIVE=s1
# sign in with Google (GS14): the OAuth client secret from the owner's Google project; leave the line out while the flag
# identity.google_sign_in is off (the key is optional). Not a CHANGE_ME: it is issued by Google, never generated here.
# GOOGLE_CLIENT_SECRET=
# filing-service field encryption: <key id>:<base64 of 32 bytes>; keep an old id listed until pnpm keys:status shows no value on it
FILING_FIELD_KEYS=k1:CHANGE_ME_B64_32
FILING_FIELD_KEY_ACTIVE=k1
# conversation-service message body encryption: <key id>:<base64 of 32 bytes>; keep an old id listed until pnpm keys:status shows no value on it
CONVERSATION_BODY_KEYS=k1:CHANGE_ME_B64_32
CONVERSATION_BODY_KEY_ACTIVE=k1
# compliance-service field encryption (AML answers and owners): <key id>:<base64 of 32 bytes>; keep an old id listed until pnpm keys:status shows no value on it
COMPLIANCE_FIELD_KEYS=k1:CHANGE_ME_B64_32
COMPLIANCE_FIELD_KEY_ACTIVE=k1
# accounting-service field encryption (people and payroll, TX12): <key id>:<base64 of 32 bytes>; keep an old id listed until pnpm keys:status shows no value on it
ACCOUNTING_FIELD_KEYS=k1:CHANGE_ME_B64_32
ACCOUNTING_FIELD_KEY_ACTIVE=k1
`,
    'nats-secrets.env.example': secretsExample(natsUsers(loadCatalogue(root))),
    'apps/kustomization.yaml': appsKustomization(e, app, data),
    'apps/kong.yml': `# Generated from base/apps/kong/kong.yml for ${name}. Do not edit.\n${kong}`,
    ...(env.mailCheck
      ? { [`apps/${MAIL_CHECK_FILE}`]: `${header(name)}${mailCheckYaml(app)}` }
      : {}),
    'apps/namespace.yaml': namespaceYaml(app, e, 'apps'),
    'apps/certificate.yaml': certificateYaml(e),
    'apps/quota.yaml': quotaYaml(env.quota),
    'apps/limitrange.yaml': limitRangeYaml('1Gi'),
    'data/kustomization.yaml': dataKustomization(e, app, data),
    'data/namespace.yaml': namespaceYaml(data, e, 'data'),
    'data/postgres-roles.yaml': postgresRolesYaml(name),
    'data/quota.yaml': quotaYaml(
      env.dataQuota ?? DATA_QUOTA,
      (q) => `    requests.storage: ${q.storage}\n    persistentvolumeclaims: '${q.claims}'\n`,
    ),
    'data/limitrange.yaml': limitRangeYaml(DATA_MAX_CONTAINER_MEMORY),
  };
  if (env.ha) {
    out['apps/pdb.yaml'] = pdbYaml();
    out['apps/hpa.yaml'] = hpaYaml(e);
  }
  if (canaryServices(e, names).length) {
    out[`apps/${CANARY_FILE}`] = `${header(name)}${canaryYaml(e, app, names)}`;
  }
  return out;
}

/** Writes `content` to `rel` (from the repository root), or in check mode reports it stale; true when stale. */
function emit(rel, content) {
  const file = path.join(root, rel);
  const same = existsSync(file) && readFileSync(file, 'utf8') === content;
  if (checkOnly) {
    if (!same) console.error(`stale: ${rel}`);
    return !same;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
  return false;
}

/** Files made from the contracts rather than the environment table: NetworkPolicies (P06), NATS users (P06a). */
function contractFiles() {
  const users = natsUsers(loadCatalogue(root));
  return {
    [POLICY_FILE]: networkPolicies(loadCallMap(root)),
    [K8S_CONF]: natsConf(users, 'k8s'),
    [DEV_CONF]: natsConf(users, 'dev'),
    'deploy/k8s/overlays/local-vm/nats-secrets.env.example': secretsExample(users),
  };
}

// Kyverno (Y11): the policies are cluster-wide, one set for all environments, so the environment is chosen by
// namespace: each source in deploy/platform/kyverno/policy-src becomes an Audit policy for the namespaces that only
// report and a policy named <name>-enforce (Deny) for the namespaces of the environments with `policyMode: 'Enforce'`.
// A source with the marker "# @@AUDIT_ONLY@@" (image signatures) stays Audit for all of them. local-vm (namespaces
// taxfiller, taxfiller-data) is not in ENVS, and gitea, headlamp, monitoring (Y12), cnpg-system (Y09), uptime-kuma (OP02), renovate (OP06), argo-rollouts (OP05), glitchtip (OP01) and umami (OP03) are platform pieces we own: they only report.
// Output: deploy/platform/kyverno/policies (generated, do not edit).
const KYVERNO_DIR = 'deploy/platform/kyverno';
const KYVERNO_EXTRA_AUDIT = [
  'taxfiller',
  'taxfiller-data',
  'gitea',
  'headlamp',
  'monitoring',
  'cnpg-system',
  'uptime-kuma',
  'renovate',
  'argo-rollouts', // OP05
  'glitchtip', // OP01
  'umami', // OP03
];

const envNamespaces = (n) => [`taxfiller-${n}`, `taxfiller-${n}-data`];

/** The namespaces of the environments whose policyMode is `mode`. */
export function namespacesByMode(mode, envs = ENVS) {
  return Object.entries(envs)
    .filter(([, e]) => e.policyMode === mode)
    .flatMap(([n]) => envNamespaces(n));
}

/** The namespaceSelector lines of a policy copy, indented. */
const namespaceSelector = (indent, namespaces) =>
  [
    'namespaceSelector:',
    '  matchExpressions:',
    `    - { key: kubernetes.io/metadata.name, operator: In, values: [${namespaces.join(', ')}] }`,
  ]
    .map((l) => indent + l)
    .join('\n');

/** One policy copy: the markers replaced by the validation action and the namespace selector. */
export function policyVariant(source, { suffix, action, namespaces }) {
  return source
    .replace(/^( *)# @@ACTIONS@@$/m, (_, i) => `${i}validationActions: [${action}]`)
    .replace(/^( *)# @@NAMESPACES@@$/m, (_, i) => namespaceSelector(i, namespaces))
    .replace(/^# @@AUDIT_ONLY@@\n/m, '')
    .replace(/^( {2}name: tf-[a-z-]+)$/m, `$1${suffix}`);
}

/** The copies of one source: Audit, plus Deny for the enforced namespaces unless the source is audit-only. */
export function policyCopies(source, envs = ENVS) {
  const audit = [...namespacesByMode('Audit', envs), ...KYVERNO_EXTRA_AUDIT];
  const enforce = namespacesByMode('Enforce', envs);
  if (source.includes('# @@AUDIT_ONLY@@')) {
    return [
      policyVariant(source, { suffix: '', action: 'Audit', namespaces: [...audit, ...enforce] }),
    ];
  }
  const copies = [policyVariant(source, { suffix: '', action: 'Audit', namespaces: audit })];
  if (enforce.length) {
    copies.push(policyVariant(source, { suffix: '-enforce', action: 'Deny', namespaces: enforce }));
  }
  return copies;
}

/** deploy/platform/kyverno/policies/*: file name (relative to that folder) -> content. */
function kyvernoFiles() {
  const srcDir = path.join(root, KYVERNO_DIR, 'policy-src');
  const names = readdirSync(srcDir)
    .filter((f) => f.endsWith('.yaml'))
    .sort();
  const out = {};
  for (const f of names) {
    const body = readFileSync(path.join(srcDir, f), 'utf8').replaceAll('\r\n', '\n');
    out[`policies/${f}`] =
      `# Generated by scripts/k8s-gen-overlays.mjs from policy-src/${f}. Do not edit.\n` +
      policyCopies(body).join('---\n');
  }
  out['policies/kustomization.yaml'] =
    '# Generated by scripts/k8s-gen-overlays.mjs. Do not edit.\n' +
    'apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nresources:\n' +
    names.map((f) => `  - ${f}\n`).join('');
  return out;
}

/** The value after `flag` in `argv`, or undefined. */
const argAfter = (argv, flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);

/** The prod environment with the canary switched on by the command line of --canary-preview, or null without that flag. */
export function canaryPreviewEnv(argv, base = ENVS.prod) {
  if (!argv.includes('--canary-preview')) return null;
  const list = (argAfter(argv, '--canary-services') ?? 'bff').split(',').filter(Boolean);
  return { ...base, canary: list, canaryPrometheus: argv.includes('--canary-prometheus') };
}

/** Writes the prod overlay with canary into `dir` (never inside the repository); returns the files written. */
function writeCanaryPreview(dir, env) {
  const out = path.resolve(dir);
  if (out === root || out.startsWith(root + path.sep)) {
    throw new Error('--canary-preview needs a folder outside the repository');
  }
  return writeOverlays(out, { prod: env });
}

/** The environments with error tracking forced on when argv has --error-tracking-preview <dir>, else null. */
export function errorTrackingPreviewEnvs(argv, envs = ENVS) {
  if (!argv.includes('--error-tracking-preview')) return null;
  return Object.fromEntries(
    Object.entries(envs).map(([n, e]) => [n, { ...e, errorTracking: true }]),
  );
}

/** The environments with analytics forced on when argv has --analytics-preview <dir>, else null. */
export function analyticsPreviewEnvs(argv, envs = ENVS) {
  if (!argv.includes('--analytics-preview')) return null;
  return Object.fromEntries(
    Object.entries(envs).map(([n, e]) => [
      n,
      { ...e, analytics: true, analyticsReaderOptional: true },
    ]),
  );
}

/** Writes the overlays of `envs` below `out` (deploy/k8s/overlays/<name>); returns the number of files. */
function writeOverlays(out, envs) {
  const releases = loadReleaseDigests();
  let count = 0;
  for (const [name, env] of Object.entries(envs)) {
    for (const [rel, content] of Object.entries(
      files(name, env, name === 'prod' ? releases : null),
    )) {
      const file = path.join(out, 'deploy/k8s/overlays', name, rel);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
      count++;
    }
  }
  return count;
}

// Y12: Prometheus (namespace `monitoring`, pods labelled app.kubernetes.io/name=prometheus by the operator) scrapes
// the metrics endpoint of each app a ServiceMonitor of monitors.yaml selects in the app namespace: /actuator/prometheus of
// the Kotlin services, /metrics of the BFF and of the document-service API (OP01). The app namespace denies all ingress
// (service-calls.yaml), so one policy per scraped app admits those pods on that app's port and nothing else. The ports
// come from the call map; an app without a port stops the generator. The endpoints have no token; Kong and the ingress
// route no /actuator and no /metrics path (scripts/kong-e2e.test.mjs checks both).
export const MONITORS_FILE = 'deploy/platform/monitoring/monitors.yaml';
export const SCRAPE_POLICY_FILE = 'deploy/k8s/base/apps/policies/metrics-scrape.yaml';
const APP_NAMESPACE = 'taxfiller';

/** The `app` values one ServiceMonitor selects: `matchExpressions` (`app In [...]`) and `matchLabels.app`. */
function monitoredApps(monitor) {
  const selector = monitor.spec?.selector ?? {};
  const listed = (selector.matchExpressions ?? [])
    .filter((e) => e.key === 'app' && e.operator === 'In')
    .flatMap((e) => e.values ?? []);
  return selector.matchLabels?.app ? [...listed, selector.matchLabels.app] : listed;
}

/** The `app` values every ServiceMonitor that selects services of the app namespace names, sorted, each once. */
export function scrapeTargets(rootDir = root) {
  const docs = parseAllDocuments(readFileSync(path.join(rootDir, MONITORS_FILE), 'utf8')).map(
    (d) => d.toJS() ?? {},
  );
  const monitors = docs.filter(
    (d) =>
      d.kind === 'ServiceMonitor' &&
      (d.spec?.namespaceSelector?.matchNames ?? []).includes(APP_NAMESPACE),
  );
  const apps = new Set(monitors.flatMap(monitoredApps));
  if (apps.size === 0)
    throw new Error(`${MONITORS_FILE}: no ServiceMonitor selecting apps of ${APP_NAMESPACE}`);
  return [...apps].sort();
}

/** The NetworkPolicies admitting Prometheus to each scraped app's port (`services`: the call map's services). */
export function metricsScrapePolicy(apps, services) {
  const missing = apps.filter((a) => !services[a]?.port);
  if (missing.length)
    throw new Error(`${CALL_MAP}: no port for scraped app(s) ${missing.join(', ')}`);
  const out = [
    `# Generated by scripts/k8s-gen-overlays.mjs from ${MONITORS_FILE} and ${CALL_MAP} (Y12). Do not edit.`,
    '# Prometheus in the namespace monitoring may read the metrics endpoint of each scraped app, on its own port only.',
  ];
  for (const app of apps) {
    out.push(
      '---',
      'apiVersion: networking.k8s.io/v1',
      'kind: NetworkPolicy',
      'metadata:',
      `  name: allow-scrape-${app}`,
      '  namespace: taxfiller',
      'spec:',
      '  podSelector:',
      `    matchLabels: { app: ${app} }`,
      '  policyTypes: [Ingress]',
      '  ingress:',
      '    - from:',
      '        - namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: monitoring } }',
      '          podSelector: { matchLabels: { app.kubernetes.io/name: prometheus } }',
      '      ports:',
      `        - { protocol: TCP, port: ${services[app].port} }`,
    );
  }
  return out.join('\n') + '\n';
}

/** Files made from the monitoring definitions: the scrape NetworkPolicies (Y12). */
function monitoringFiles() {
  return {
    [SCRAPE_POLICY_FILE]: metricsScrapePolicy(scrapeTargets(root), loadCallMap(root).services),
  };
}

function main() {
  const errorEnvs = errorTrackingPreviewEnvs(process.argv);
  if (errorEnvs) {
    const dir = argAfter(process.argv, '--error-tracking-preview');
    const out = path.resolve(dir ?? '');
    if (!dir || out === root || out.startsWith(root + path.sep)) {
      throw new Error('--error-tracking-preview needs a folder outside the repository');
    }
    console.log(`error tracking preview: ${writeOverlays(out, errorEnvs)} files in ${dir}`);
    return;
  }
  const analyticsEnvs = analyticsPreviewEnvs(process.argv);
  if (analyticsEnvs) {
    const dir = argAfter(process.argv, '--analytics-preview');
    const out = path.resolve(dir ?? '');
    if (!dir || out === root || out.startsWith(root + path.sep)) {
      throw new Error('--analytics-preview needs a folder outside the repository');
    }
    console.log(`analytics preview: ${writeOverlays(out, analyticsEnvs)} files in ${dir}`);
    return;
  }
  const previewEnv = canaryPreviewEnv(process.argv);
  if (previewEnv) {
    const dir = argAfter(process.argv, '--canary-preview');
    console.log(`canary preview: ${writeCanaryPreview(dir, previewEnv)} files in ${dir}`);
    return;
  }
  const releases = loadReleaseDigests();
  let stale = 0;
  for (const [name, env] of Object.entries(ENVS)) {
    for (const [rel, content] of Object.entries(
      files(name, env, name === 'prod' ? releases : null),
    )) {
      if (emit(`deploy/k8s/overlays/${name}/${rel}`, content)) stale++;
    }
  }
  for (const [rel, content] of Object.entries(kyvernoFiles())) {
    if (emit(`${KYVERNO_DIR}/${rel}`, content)) stale++;
  }
  for (const [rel, content] of Object.entries(contractFiles())) {
    if (emit(rel, content)) stale++;
  }
  for (const [rel, content] of Object.entries(monitoringFiles())) {
    if (emit(rel, content)) stale++;
  }
  if (checkOnly && stale) {
    console.error('overlays are out of date: run `pnpm k8s:gen`');
    process.exit(1);
  }
  console.log(checkOnly ? 'overlays are up to date' : 'overlays written');
}

// Imported by the tests without side effects; run as a script it writes or checks the overlays.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
