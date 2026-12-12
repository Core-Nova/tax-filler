// Offline check of the security headers of the web build (P02): infra/docker/client-nginx.conf and
// client-security-headers.conf, shipped in the client image. Fails when a header or a CSP directive is missing.
// Runs in `pnpm gateway:check` and `pnpm lint`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (f) => readFileSync(new URL(`../infra/docker/${f}`, import.meta.url), 'utf8');
const nginx = read('client-nginx.conf');
const headers = read('client-security-headers.conf');
const dockerfile = readFileSync(new URL('../apps/client/Dockerfile', import.meta.url), 'utf8');
const header = (name) => headers.match(new RegExp(`^add_header ${name} (.+?) always;$`, 'm'))?.[1];
const policy = nginx.match(/^\s+default "(.+?)";$/m)?.[1] ?? '';
const directives = Object.fromEntries(
  policy.split(';').map((d) => {
    const [k, ...v] = d.trim().split(/\s+/);
    return [k, v.join(' ')];
  }),
);

test('every fixed header is set, always', () => {
  assert.equal(header('X-Content-Type-Options'), '"nosniff"');
  assert.equal(header('Referrer-Policy'), '"strict-origin-when-cross-origin"');
  assert.equal(header('Cross-Origin-Opener-Policy'), '"same-origin"');
  assert.equal(header('X-Frame-Options'), '"DENY"');
  const pp = header('Permissions-Policy') ?? '';
  for (const f of ['camera', 'microphone', 'geolocation'])
    assert.match(pp, new RegExp(`${f}=\\(\\)`));
  assert.ok(header('Content-Security-Policy'), 'CSP header missing');
  assert.ok(header('Content-Security-Policy-Report-Only'), 'report-only header missing');
  assert.ok(header('Strict-Transport-Security'), 'HSTS header missing');
});

test('the CSP is strict', () => {
  assert.equal(directives['default-src'], "'self'");
  assert.equal(directives['script-src'], "'self'", 'no inline or remote scripts');
  assert.equal(directives['connect-src'], "'self' https://s3.$host");
  assert.equal(directives['img-src'], "'self' data: blob:");
  assert.equal(directives['frame-ancestors'], "'none'");
  assert.equal(directives['base-uri'], "'self'");
  assert.equal(directives['form-action'], "'self'");
  assert.equal(directives['object-src'], "'none'");
  assert.doesNotMatch(policy, /unsafe-eval|\*|http:/);
});

test('uploads: the storage host of every environment is the one the policy allows', () => {
  const generator = readFileSync(new URL('./k8s-gen-overlays.mjs', import.meta.url), 'utf8');
  assert.match(generator, /const s3Host = \(env\) => `s3\.\$\{env\.host\}`;/);
  const policies = nginx.match(/connect-src [^;]+;/g);
  assert.deepEqual(policies, Array(2).fill("connect-src 'self' https://s3.$host;"));
});

test('TLS only: upgrade-insecure-requests and HSTS depend on the forwarded protocol', () => {
  assert.match(nginx, /"; upgrade-insecure-requests" ".*; upgrade-insecure-requests"/);
  assert.match(
    nginx,
    /map \$http_x_forwarded_proto \$hsts \{[^}]*https "max-age=\d{8,}; includeSubDomains"/,
  );
});

test('dev only reports, the other environments enforce', () => {
  assert.match(nginx, /map \$host \$csp_mode \{ default enforce; ~\^dev\\\. report; \}/);
  assert.match(nginx, /map \$csp_mode \$csp_enforced \{ enforce \$csp_policy;/);
  assert.match(nginx, /map \$csp_mode \$csp_report_only \{ report \$csp_policy;/);
});

test('every location that answers includes the headers, and the image ships the file', () => {
  const locations = nginx.match(/location [^{]+\{[^}]*\}/g).filter((l) => !l.includes('/healthz'));
  assert.ok(locations.length >= 3);
  for (const l of locations) assert.match(l, /include \/etc\/nginx\/security-headers\.conf;/, l);
  assert.match(dockerfile, /client-security-headers\.conf \/etc\/nginx\/security-headers\.conf/);
});
