import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  ENVS,
  SCAN_COUNTRIES,
  SCAN_WORKERS,
  checkScanWorkers,
  files,
  imagesBlock,
  loadRelease,
  namespacesByMode,
  policyCopies,
  pullSecretPatch,
} from './k8s-gen-overlays.mjs';
import { GHCR, LOCAL_REGISTRY } from './lib/releases.mjs';

const DIGEST = `sha256:${'a'.repeat(64)}`;
const TAG = 'sha-0123456789ab';
const release = (images, registry = GHCR) => ({ registry, images });

function releaseFile(content) {
  const dir = mkdtempSync(join(tmpdir(), 'release-'));
  const file = join(dir, 'dev.json');
  writeFileSync(file, JSON.stringify(content));
  return { file, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('no release file means no images block and no pull Secret', () => {
  assert.equal(loadRelease('dev', join(tmpdir(), 'no-such-release', 'dev.json')), null);
  assert.equal(imagesBlock(null), '');
  assert.equal(pullSecretPatch(null), '');
});

test('a release file pins each service by digest in its registry; GHCR images get the pull Secret', () => {
  const { file, cleanup } = releaseFile(release({ bff: { tag: TAG, digest: DIGEST } }));
  try {
    const loaded = loadRelease('dev', file);
    assert.equal(
      imagesBlock(loaded),
      `images:\n  - name: localhost:5000/taxfiller/bff # ${TAG}\n    newName: ${GHCR}/bff\n    digest: ${DIGEST}\n`,
    );
    assert.match(pullSecretPatch(loaded), /"imagePullSecrets":\[\{"name":"ghcr-pull"\}\]/);
    assert.equal(pullSecretPatch(release({}, LOCAL_REGISTRY)), '');
  } finally {
    cleanup();
  }
});

test('only the environment with a release changes, and only in its apps kustomization', () => {
  const pinned = files('dev', ENVS.dev, release({ bff: { tag: TAG, digest: DIGEST } }));
  const plain = files('dev', ENVS.dev);
  const changed = Object.keys(plain).filter((name) => plain[name] !== pinned[name]);
  assert.deepEqual(changed, ['apps/kustomization.yaml']);
});

test('an unknown service, a tag instead of a digest and a foreign registry are refused', () => {
  const cases = [
    [release({ nope: { tag: TAG, digest: DIGEST } }), /unknown service "nope"/],
    [release({ bff: { tag: TAG, digest: '1.4.0' } }), /needs a digest/],
    [release({ bff: { tag: 'dev', digest: DIGEST } }), /needs a tag/],
    [release({}, 'docker.io/someone'), /registry must be/],
  ];
  for (const [content, message] of cases) {
    const { file, cleanup } = releaseFile(content);
    try {
      assert.throws(() => loadRelease('dev', file), message);
    } finally {
      cleanup();
    }
  }
});

test('Y12, OP01: Prometheus may scrape each monitored app (Spring services, BFF, document-service API) on its own port only, and the committed policies are current', async () => {
  const { SCRAPE_POLICY_FILE, metricsScrapePolicy, scrapeTargets } =
    await import('./k8s-gen-overlays.mjs');
  const { loadCallMap } = await import('./lib/service-calls.mjs');
  const { readFileSync } = await import('node:fs');
  const apps = scrapeTargets();
  assert.ok(apps.includes('tax-engine') && apps.includes('billing-service') && apps.length >= 15);
  assert.ok(apps.includes('bff') && apps.includes('document-service'));
  assert.deepEqual(apps, [...new Set(apps)].sort(), 'sorted, each app once');
  assert.ok(
    !apps.includes('document-worker-bg'),
    'the scan workers have a PodMonitor and their own policy',
  );
  const services = loadCallMap().services;
  const yaml = metricsScrapePolicy(apps, services);
  assert.equal(readFileSync(join(import.meta.dirname, '..', SCRAPE_POLICY_FILE), 'utf8'), yaml);
  const docs = yaml.split('\n---\n').slice(1);
  assert.equal(docs.length, apps.length);
  for (const [i, app] of apps.entries()) {
    assert.match(docs[i], new RegExp(`matchLabels: \\{ app: ${app} \\}`));
    assert.match(
      docs[i],
      /kubernetes\.io\/metadata\.name: monitoring \} \}\n {10}podSelector: \{ matchLabels: \{ app\.kubernetes\.io\/name: prometheus/,
    );
    assert.match(
      docs[i],
      new RegExp(`port: ${services[app].port} \\}\\n$|port: ${services[app].port} \\}$`),
    );
    assert.equal(docs[i].match(/port: \d+/g).length, 1, `${app}: one port`);
  }
  assert.throws(() => metricsScrapePolicy(['no-such-service'], services), /no port/);
});

test('every scanner country has its worker manifest, image stage and build entry (CY14)', () => {
  assert.deepEqual(checkScanWorkers(), []);
  assert.deepEqual(SCAN_COUNTRIES, ['BG']);
  assert.deepEqual(SCAN_WORKERS, ['document-worker-bg']);
});

test('a country without its pieces is reported', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scan-'));
  try {
    const problems = checkScanWorkers(dir);
    assert.ok(problems.some((p) => /worker-bg\.yaml is missing/.test(p)));
    assert.ok(problems.some((p) => /no stage worker-bg/.test(p)));
    assert.ok(
      problems.some((p) => /docker-build-all\.sh does not know document-worker-bg/.test(p)),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const POLICY = [
  'apiVersion: policies.kyverno.io/v1',
  'kind: ValidatingPolicy',
  'metadata:',
  '  name: tf-example',
  'spec:',
  '  # @@ACTIONS@@',
  '  matchConstraints:',
  '    # @@NAMESPACES@@',
  '    resourceRules: []',
  '',
].join('\n');

test('policy mode follows the environment table: prod and staging deny, dev reports (Y11)', () => {
  assert.deepEqual(namespacesByMode('Enforce'), [
    'taxfiller-staging',
    'taxfiller-staging-data',
    'taxfiller-prod',
    'taxfiller-prod-data',
  ]);
  assert.deepEqual(namespacesByMode('Audit'), ['taxfiller-dev', 'taxfiller-dev-data']);
});

test('a policy source becomes an Audit copy and a Deny copy for the enforced namespaces (Y11)', () => {
  const [audit, enforce, ...more] = policyCopies(POLICY);
  assert.equal(more.length, 0);
  assert.match(audit, /name: tf-example\n/);
  assert.match(audit, /validationActions: \[Audit\]/);
  assert.match(
    audit,
    /values: \[taxfiller-dev, taxfiller-dev-data, taxfiller, taxfiller-data, gitea, headlamp, monitoring, cnpg-system, uptime-kuma, renovate, argo-rollouts, glitchtip, umami\]/,
  );
  assert.match(enforce, /name: tf-example-enforce\n/);
  assert.match(enforce, /validationActions: \[Deny\]/);
  assert.match(
    enforce,
    /values: \[taxfiller-staging, taxfiller-staging-data, taxfiller-prod, taxfiller-prod-data\]/,
  );
  assert.doesNotMatch(audit + enforce, /@@/);
});

test('an audit-only policy stays Audit in every namespace, enforced ones included (Y11)', () => {
  const copies = policyCopies('# @@AUDIT_ONLY@@\n' + POLICY);
  assert.equal(copies.length, 1);
  assert.match(copies[0], /validationActions: \[Audit\]/);
  assert.match(copies[0], /taxfiller-prod-data/);
  assert.doesNotMatch(copies[0], /Deny|-enforce|@@/);
});

test('every Argo CD environment re-runs the service role script on its existing data volume, as a sync hook', async () => {
  const { ENVS, files } = await import('./k8s-gen-overlays.mjs');
  for (const n of ['dev', 'staging', 'prod']) {
    const out = files(n, ENVS[n]);
    assert.match(out['data/kustomization.yaml'], /^ {2}- postgres-roles\.yaml$/m, n);
    const job = out['data/postgres-roles.yaml'];
    assert.match(job, /argocd\.argoproj\.io\/hook: Sync/);
    assert.match(job, /hook-delete-policy: BeforeHookCreation/);
    assert.match(job, /sh \/init\/01-service-databases\.sh/);
    assert.match(job, /configMap: \{ name: postgres-init/);
    for (const key of ['POSTGRES_SUPERUSER', 'POSTGRES_SUPERPASS', 'SERVICE_DB_PASSWORD']) {
      assert.match(job, new RegExp(`key: ${key} `), key);
    }
    assert.doesNotMatch(job, /value: (?!postgres \}|\/tmp \})/, 'no literal credential');
    assert.match(
      job,
      /matchLabels: \{ app: postgres-roles \}/,
      'the policy admits the job to PostgreSQL',
    );
    // a plain Job cannot be patched once its template changes: the bucket Job is a hook too
    assert.match(
      out['data/kustomization.yaml'],
      /"name":"seaweedfs-buckets","annotations":\{[^}]*"argocd\.argoproj\.io\/hook":"Sync"/,
    );
  }
});

test('U14: only staging carries the mail sandbox CronJob, and it is suspended', async () => {
  const { ENVS, files, mailCheckYaml } = await import('./k8s-gen-overlays.mjs');
  assert.ok(files('staging', ENVS.staging)['apps/mail-sandbox-check.yaml']);
  for (const n of ['dev', 'prod']) {
    assert.equal(files(n, ENVS[n])['apps/mail-sandbox-check.yaml'], undefined);
  }
  const y = mailCheckYaml('taxfiller-staging');
  assert.match(y, /suspend: true/);
  assert.match(y, /concurrencyPolicy: Forbid/);
  assert.doesNotMatch(y, /value: /); // no literal values: every setting comes from the optional Secret
});

test('OP01: the BFF gets the GlitchTip DSN only from an optional Secret key, and no environment turns it on yet', async () => {
  const { ENVS, ERROR_TRACKING_KEY, errorTrackingPatch, files } =
    await import('./k8s-gen-overlays.mjs');
  for (const [n, env] of Object.entries(ENVS)) {
    assert.equal(errorTrackingPatch(env), '', `${n} must not report errors yet`);
    assert.doesNotMatch(files(n, env)['apps/kustomization.yaml'], /ERROR_TRACKING/);
  }
  const patch = errorTrackingPatch({ ...ENVS.prod, name: 'prod', errorTracking: true });
  assert.match(patch, /target: \{ kind: Deployment, name: bff \}/);
  assert.match(patch, /"name": "ERROR_TRACKING_DSN"/);
  assert.match(patch, new RegExp(`"key": "${ERROR_TRACKING_KEY}"`));
  assert.match(patch, /"optional": true/);
  assert.doesNotMatch(patch, /"value": "http/); // never a literal DSN
  // document-service: the API and every scan worker, with their own key and the environment's name
  const { DOCUMENT_ERROR_TRACKING_KEY, SCAN_WORKERS } = await import('./k8s-gen-overlays.mjs');
  for (const n of ['document-service', ...SCAN_WORKERS]) {
    assert.match(patch, new RegExp(`target: \\{ kind: Deployment, name: ${n} \\}`));
  }
  assert.match(patch, new RegExp(`"key": "${DOCUMENT_ERROR_TRACKING_KEY}"`));
  assert.match(patch, /"name": "ERROR_TRACKING_ENVIRONMENT",\s+"value": "prod"/);
  // every deployed Kotlin service that depends on libs/web: derived, not listed by hand
  const { KOTLIN_ERROR_TRACKING_KEY, KOTLIN_ERROR_SERVICES } =
    await import('./k8s-gen-overlays.mjs');
  const kotlin = Object.keys(KOTLIN_ERROR_SERVICES);
  for (const n of [
    'identity-service',
    'tax-engine',
    'filing-service',
    'submission-service',
    'billing-service',
  ]) {
    assert.ok(kotlin.includes(n), `${n} reports errors`);
  }
  for (const n of ['bff', 'document-service', 'kong', 'client', 'admin-web']) {
    assert.ok(!kotlin.includes(n), `${n} is not a Kotlin reporter`);
  }
  for (const [n, flagsVar] of Object.entries(KOTLIN_ERROR_SERVICES)) {
    assert.match(patch, new RegExp(`target: \\{ kind: Deployment, name: ${n} \\}`));
    assert.match(patch, /taxfiller\.io~1error-reports/);
    if (flagsVar) {
      assert.match(patch, new RegExp(`target: \\{ kind: ConfigMap, name: ${n}-config \\}`));
      // V16: the environment's own flags for the service come first (prod: email.terms_changed for identity-service)
      const own = (ENVS.prod.flags?.[n] ?? []).map((f) => `${f.replace('.', '\\.')},`).join('');
      assert.match(
        patch,
        new RegExp(`"path": "/data/${flagsVar}",\\s+"value": "${own}ops.error_reporting"`),
      );
    }
  }
  assert.match(patch, new RegExp(`"key": "${KOTLIN_ERROR_TRACKING_KEY}"`));
  assert.match(patch, /"path": "\/data\/TAXFILLER_ENVIRONMENT",\s+"value": "prod"/);
});

test('OP01: error flags are appended to what the base already sets, never replace it', async () => {
  const { mkdirSync } = await import('node:fs');
  const { baseFlags, errorFlagsValue } = await import('./k8s-gen-overlays.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'flags-'));
  try {
    const svc = join(dir, 'deploy/k8s/base/apps/x-service');
    mkdirSync(svc, { recursive: true });
    writeFileSync(
      join(svc, 'deployment.yaml'),
      'kind: ConfigMap\nmetadata:\n  name: x-service-config\ndata:\n  X_FLAGS_ENABLED: "a.one, b.two"\n  EMPTY: ""\n',
    );
    assert.deepEqual(baseFlags('x-service', 'X_FLAGS_ENABLED', dir), ['a.one', 'b.two']);
    assert.equal(
      errorFlagsValue('x-service', 'X_FLAGS_ENABLED', dir),
      'a.one,b.two,ops.error_reporting',
    );
    assert.equal(errorFlagsValue('x-service', 'EMPTY', dir), 'ops.error_reporting');
    assert.equal(errorFlagsValue('x-service', 'MISSING', dir), 'ops.error_reporting');
    assert.equal(errorFlagsValue('nope', 'X', dir), 'ops.error_reporting');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('OP01: --error-tracking-preview forces errorTracking on in a copy and leaves the table alone', async () => {
  const { ENVS, errorTrackingPreviewEnvs } = await import('./k8s-gen-overlays.mjs');
  assert.equal(errorTrackingPreviewEnvs(['node', 'gen']), null);
  const envs = errorTrackingPreviewEnvs(['node', 'gen', '--error-tracking-preview', '/x']);
  assert.deepEqual(Object.keys(envs), Object.keys(ENVS));
  for (const [n, e] of Object.entries(envs)) {
    assert.equal(e.errorTracking, true);
    assert.notEqual(ENVS[n].errorTracking, true, `${n}: the committed default stays off`);
  }
});

test('OP03: analytics is off everywhere, refused while admin-service is not deployed, and secret-only when on', async () => {
  const { ENVS, UMAMI_URL, UMAMI_SECRET_KEYS, analyticsPatch, files } =
    await import('./k8s-gen-overlays.mjs');
  for (const [n, env] of Object.entries(ENVS)) {
    assert.notEqual(env.analytics, true, `${n}: the committed default stays off`);
    assert.equal(analyticsPatch({ ...env, name: n }), '');
    assert.doesNotMatch(files(n, env)['apps/kustomization.yaml'], /UMAMI/);
  }
  const on = { ...ENVS.prod, name: 'prod', analytics: true };
  assert.throws(() => analyticsPatch(on, { bff: 2 }), /needs admin-service deployed/);
  assert.throws(
    () => analyticsPatch(on, { bff: 2 }),
    /not listed in base\/apps\/kustomization\.yaml/,
  );
  const patch = analyticsPatch(on, { 'admin-service': 1 });
  assert.match(patch, /target: \{ kind: ConfigMap, name: admin-service-config \}/);
  assert.match(patch, new RegExp(`"value": "${UMAMI_URL}"`));
  assert.match(patch, /target: \{ kind: Deployment, name: admin-service \}/);
  for (const key of Object.values(UMAMI_SECRET_KEYS)) {
    assert.match(patch, new RegExp(`"key": "${key}",\\s+"optional": true`));
  }
  // the website id and the account come only from the Secret
  assert.doesNotMatch(patch, /"name": "UMAMI_(WEBSITE_ID|USERNAME|PASSWORD)",\s+"value"/);
  // the sender (the BFF) comes with the reader
  assert.match(patch, /target: \{ kind: Deployment, name: bff \}/);
});

test('OP03: the sender part hands the BFF the address and the website id only, from the Secret', async () => {
  const { ENVS, UMAMI_URL, analyticsSenderPatch, analyticsPatch } =
    await import('./k8s-gen-overlays.mjs');
  for (const [n, env] of Object.entries(ENVS)) {
    assert.equal(analyticsSenderPatch({ ...env, name: n }), '', `${n}: off by default`);
  }
  const on = { ...ENVS.prod, name: 'prod', analytics: true };
  const sender = analyticsSenderPatch(on);
  assert.match(sender, /target: \{ kind: ConfigMap, name: bff-config \}/);
  assert.match(sender, new RegExp(`"path": "/data/UMAMI_URL",\\s+"value": "${UMAMI_URL}"`));
  assert.match(sender, /target: \{ kind: Deployment, name: bff \}/);
  assert.match(
    sender,
    /"name": "UMAMI_WEBSITE_ID",\s+"valueFrom": \{\s+"secretKeyRef": \{\s+"name": "app-credentials",\s+"key": "UMAMI_WEBSITE_ID",\s+"optional": true/,
  );
  // the sender never signs in to Umami and touches nothing of admin-service
  assert.doesNotMatch(sender, /UMAMI_(USERNAME|PASSWORD)/);
  assert.doesNotMatch(sender, /admin-service/);
  // the switch as a whole still waits for admin-service
  assert.throws(() => analyticsPatch(on, { bff: 2 }), /needs admin-service deployed/);
});

test('OP03: the analytics preview forces the switch on, skips the reader only where admin-service is not deployed', async () => {
  const { ENVS, analyticsPreviewEnvs, analyticsReaderPatch, analyticsPatch, files } =
    await import('./k8s-gen-overlays.mjs');
  assert.equal(analyticsPreviewEnvs(['node', 'x']), null);
  const envs = analyticsPreviewEnvs(['--analytics-preview', 'dir']);
  assert.deepEqual(Object.keys(envs), Object.keys(ENVS));
  for (const [n, e] of Object.entries(envs)) {
    assert.equal(e.analytics, true);
    assert.notEqual(ENVS[n].analytics, true, `${n}: the committed default stays off`);
    // both parts: the BFF sends, admin-service reads
    const apps = files(n, e)['apps/kustomization.yaml'];
    assert.match(apps, /name: bff-config/);
    assert.match(apps, /UMAMI_WEBSITE_ID/);
    assert.match(apps, /UMAMI_USERNAME/);
    assert.match(apps, /UMAMI_PASSWORD/);
  }
  const on = { ...envs.prod, name: 'prod' };
  assert.equal(analyticsReaderPatch(on, { bff: 2 }), '');
  // where admin-service is deployed the reader part is applied even in the preview
  assert.match(analyticsPatch(on, { 'admin-service': 1 }), /admin-service-config/);
  assert.match(analyticsPatch(on, { 'admin-service': 1 }), /UMAMI_PASSWORD/);
});

test('V16: an environment flag lands in the service flag variable after the base, once, and only where it is set', async () => {
  const { readFileSync } = await import('node:fs');
  const { parse } = await import('yaml');
  const { ENVS, envFlagPatch, flagsVarOf } = await import('./k8s-gen-overlays.mjs');
  assert.deepEqual(ENVS.prod.flags, { 'identity-service': ['email.terms_changed'] });
  assert.equal(ENVS.dev.flags, undefined);
  assert.equal(ENVS.staging.flags, undefined);
  // V34: the health-data consent is on in dev only (the owner switches staging and prod: healthDataConsent in the table)
  const { envFlagMap } = await import('./k8s-gen-overlays.mjs');
  assert.deepEqual(envFlagMap(ENVS.dev), { 'filing-service': ['consent.health_data'] });
  assert.deepEqual(envFlagMap(ENVS.staging), {});
  assert.deepEqual(envFlagMap(ENVS.prod), { 'identity-service': ['email.terms_changed'] });
  assert.deepEqual(envFlagMap({ ...ENVS.prod, healthDataConsent: true }), {
    'identity-service': ['email.terms_changed'],
    'filing-service': ['consent.health_data'],
  });
  assert.equal(flagsVarOf('filing-service'), 'FILING_FLAGS_ENABLED');
  assert.match(
    envFlagPatch(ENVS.dev),
    /"path": "\/data\/FILING_FLAGS_ENABLED",\s+"value": "consent.health_data"/,
  );
  assert.equal(flagsVarOf('identity-service'), 'IDENTITY_FLAGS_ENABLED');
  const registry = parse(readFileSync('flags/registry.yaml', 'utf8'));
  for (const flags of Object.values(ENVS.prod.flags)) {
    for (const f of flags) assert.ok(registry.flags[f], `${f} is in flags/registry.yaml`);
  }
  const patch = envFlagPatch({ ...ENVS.prod, errorTracking: false });
  assert.match(patch, /name: identity-service-config/);
  assert.match(patch, /"path": "\/data\/IDENTITY_FLAGS_ENABLED",\s+"value": "email.terms_changed"/);
  assert.equal(envFlagPatch(ENVS.staging), '');
  // with error tracking on, the error patch writes the variable and carries the flag
  assert.equal(
    envFlagPatch({ ...ENVS.prod, errorTracking: true }, undefined, {
      'identity-service': 'IDENTITY_FLAGS_ENABLED',
    }),
    '',
  );
  assert.throws(() => envFlagPatch({ flags: { 'no-such-service': ['x'] } }), /no \*_FLAGS_ENABLED/);
});

test('V16: with error tracking on, the error flags carry the environment flags too', async () => {
  const { errorFlagsValue } = await import('./k8s-gen-overlays.mjs');
  assert.equal(
    errorFlagsValue('identity-service', 'IDENTITY_FLAGS_ENABLED', undefined, [
      'email.terms_changed',
    ]),
    'email.terms_changed,ops.error_reporting',
  );
});

test("document-service's scan workers are admitted where document-service is, and every environment hands them the flag snapshot addresses", async () => {
  const { loadCallMap, networkPolicies } = await import('./lib/service-calls.mjs');
  const { readFileSync } = await import('node:fs');
  const map = {
    services: { a: { port: 1 }, b: { port: 2, workers: 'example.io/pool' } },
    calls: [{ id: 'b-a', from: 'b', to: 'a', auth: 'keys', route: 'GET /x' }],
  };
  const yaml = networkPolicies(map);
  assert.match(yaml, /podSelector: \{ matchLabels: \{ app: b \} \} # b-a\n/);
  assert.match(
    yaml,
    /podSelector: \{ matchExpressions: \[\{ key: example\.io\/pool, operator: Exists \}\] \} # b-a \(b workers\)\n/,
  );
  // the real map: the workers reach identity's token endpoint and admin-service's snapshot as document-service
  const real = networkPolicies(loadCallMap());
  const admin = real.split('\n---\n').find((d) => d.includes('name: allow-calls-to-admin-service'));
  assert.match(admin, /taxfiller\.io\/scan-country, operator: Exists .*document-flag-snapshot/);
  for (const env of ['dev', 'staging', 'prod']) {
    const k = readFileSync(
      join(import.meta.dirname, '..', 'deploy/k8s/overlays', env, 'apps/kustomization.yaml'),
      'utf8',
    );
    assert.match(k, new RegExp(`"value": "http://admin-service\\.taxfiller-${env}\\.svc:8087"`));
    assert.match(
      k,
      new RegExp(`"value": "http://identity-service\\.taxfiller-${env}\\.svc:8081/oauth2/token"`),
    );
  }
});
