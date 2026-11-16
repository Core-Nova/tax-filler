// Live end-to-end sign-in over HTTPS against the k3s cluster, acting as a browser.
//   node scripts/smoke-cluster.mjs
// Trusts deploy/k8s/local-ca.crt: when NODE_EXTRA_CA_CERTS is not set the script re-runs itself with it.
// Needs the apps deployed (scripts/vm-k8s-apps.sh). Note: /login is rate limited to 5 per minute per
// IP; wait a minute after scripts/vm-k8s-apps-check.sh before running this.
// Mailpit is reached through `kubectl port-forward` started inside the VM (nothing is exposed
// publicly); set MAILPIT_URL to use another address and skip the port-forward.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const caFile = path.resolve(here, '../deploy/k8s/local-ca.crt');
if (!process.env.NODE_EXTRA_CA_CERTS) {
  const re = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
    stdio: 'inherit',
    env: { ...process.env, NODE_EXTRA_CA_CERTS: caFile },
  });
  process.exit(re.status ?? 1);
}

const base = process.env.BASE_URL ?? 'https://taxfiller.localhost';
let mailpit = process.env.MAILPIT_URL;
let forward;
if (!mailpit) {
  mailpit = 'http://127.0.0.1:18025';
  forward = spawn(
    'wsl',
    [
      '-d',
      'Ubuntu-24.04',
      '--',
      'bash',
      '-c',
      'KUBECONFIG=$HOME/.kube/config exec kubectl -n taxfiller-data port-forward svc/mailpit 18025:8025',
    ],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 40; i += 1) {
    try {
      if ((await fetch(`${mailpit}/api/v1/info`)).ok) break;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}
const cleanup = () => forward?.kill();
process.on('exit', cleanup);

const email = `smoke-${Date.now()}@example.test`;
const password = 'correct horse battery';
const step = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
};

/** Minimal cookie jar per host, behaving like a browser for Secure and __Host- cookies. */
const jars = new Map();
const rawSetCookies = [];
async function browse(url, init = {}) {
  const u = new URL(url);
  const jar = jars.get(u.host) ?? new Map();
  jars.set(u.host, jar);
  const headers = new Headers(init.headers ?? {});
  if (jar.size) headers.set('cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '));
  const res = await fetch(u, { ...init, headers, redirect: 'manual' });
  for (const sc of res.headers.getSetCookie()) {
    rawSetCookies.push({ host: u.host, value: sc });
    const [pair] = sc.split(';');
    const i = pair.indexOf('=');
    const name = pair.slice(0, i).trim();
    const value = pair.slice(i + 1).trim();
    if (name.startsWith('__Host-') && !/;\s*secure/i.test(sc)) {
      console.log(
        `FAIL  cookie ${name} uses the __Host- prefix without Secure; a browser drops it`,
      );
      process.exitCode = 1;
      continue;
    }
    if (value === '' || /max-age=0/i.test(sc)) jar.delete(name);
    else jar.set(name, value);
  }
  return res;
}
const json = (body, method = 'POST', extra = {}) => ({
  method,
  headers: { 'content-type': 'application/json', ...extra },
  body: JSON.stringify(body),
});

try {
  step('web app is served over HTTPS', (await browse(`${base}/`)).status === 200);

  // 1. register and verify through the BFF
  const reg = await browse(`${base}/api/v1/auth/register`, json({ email, password }));
  step('register through the BFF', reg.status === 202);

  let token;
  for (let i = 0; i < 40 && !token; i += 1) {
    const list = await fetch(
      `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    ).then((r) => r.json());
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = await fetch(`${mailpit}/api/v1/message/${id}`).then((r) => r.json());
      token = /token=([A-Za-z0-9_-]+)/.exec(msg.Text ?? '')?.[1];
    }
    if (!token) await new Promise((r) => setTimeout(r, 500));
  }
  step('verification mail arrived (Mailpit)', Boolean(token));
  const ver = await browse(`${base}/api/v1/auth/verify-email`, json({ token }));
  step('verify email through the BFF', ver.status === 204);

  step('/me is refused before sign-in', (await browse(`${base}/api/v1/me`)).status === 401);

  // 2. sign-in: BFF -> identity authorize -> login form -> back to authorize -> BFF callback
  const start = await browse(`${base}/api/v1/auth/login`);
  const authorizeUrl = start.headers.get('location');
  step(
    'BFF redirects to identity on the public https address',
    start.status === 302 && authorizeUrl?.startsWith(`${base}/oauth2/authorize`),
    authorizeUrl?.slice(0, 60),
  );
  step('authorize request carries PKCE', /code_challenge_method=S256/.test(authorizeUrl ?? ''));

  const toLogin = await browse(authorizeUrl, { headers: { accept: 'text/html' } });
  const loginUrl = new URL(toLogin.headers.get('location'), authorizeUrl).toString();
  step('identity sends the browser to https /login', loginUrl.startsWith(`${base}/login`));
  const page = await browse(loginUrl, { headers: { accept: 'text/html' } });
  const html = await page.text();
  const csrf = /name="_csrf"[^>]*value="([^"]+)"/.exec(html)?.[1];
  step('identity shows a sign-in form with a CSRF field', page.status === 200 && Boolean(csrf));

  const submit = await browse(loginUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: email, password, _csrf: csrf }).toString(),
  });
  const afterLogin = new URL(submit.headers.get('location'), loginUrl).toString();
  step('password accepted', submit.status === 302 && !/error/.test(afterLogin));
  const idCookie = rawSetCookies.find((c) => /^__Host-identity=/.test(c.value))?.value ?? '';
  step(
    'identity cookie is __Host-identity, Secure, HttpOnly, SameSite=Lax',
    /;\s*secure/i.test(idCookie) && /httponly/i.test(idCookie) && /samesite=lax/i.test(idCookie),
  );

  const consent = await browse(afterLogin, { headers: { accept: 'text/html' } });
  const callbackUrl = consent.headers.get('location');
  step(
    'identity redirects back to the BFF with a code',
    callbackUrl?.startsWith(`${base}/api/v1/auth/callback?code=`),
  );
  const cb = await browse(callbackUrl);
  step('BFF completes sign-in', cb.status === 302, cb.headers.get('location') ?? '');

  // 3. the session cookie
  const sessionCookie =
    rawSetCookies.findLast((c) => /^__Host-tf_session=/.test(c.value))?.value ?? '';
  step('session cookie is named __Host-tf_session', sessionCookie !== '');
  step('session cookie is Secure', /;\s*secure/i.test(sessionCookie));
  step('session cookie is HttpOnly', /httponly/i.test(sessionCookie));
  step('session cookie is SameSite=Lax', /samesite=lax/i.test(sessionCookie));
  step(
    'session cookie has path / and no domain',
    /path=\//i.test(sessionCookie) && !/domain=/i.test(sessionCookie),
  );
  step('cookie value is an opaque id, not a token', !/eyJ/.test(sessionCookie));

  // 4. signed in
  const me = await browse(`${base}/api/v1/me`);
  const body = await me.json();
  step(
    '/me returns the signed-in user',
    me.status === 200 && body.via === 'cookie',
    `roles=${body.roles}`,
  );
  step('role is TAX_USER', Array.isArray(body.roles) && body.roles.includes('TAX_USER'));
  step('no token leaks to the browser', !JSON.stringify(body).includes('eyJ'));
  const csrfHeader = { 'x-csrf-token': body.csrfToken };

  // 5. create a case and answer S1 through the API
  const noCsrfCase = await browse(`${base}/api/v1/cases`, json({ taxYear: 2026 }));
  step('creating a case without the CSRF token is refused', noCsrfCase.status === 403);
  const created = await browse(`${base}/api/v1/cases`, json({ taxYear: 2026 }, 'POST', csrfHeader));
  const kase = await created.json();
  step(
    'case created (BFF -> filing-service)',
    [200, 201].includes(created.status),
    `status=${created.status}`,
  );
  const caseId = kase.id ?? kase.caseId;
  step('case has an id', typeof caseId === 'string', caseId);

  const first = await browse(`${base}/api/v1/cases/${caseId}/interview`);
  const interview = await first.text();
  step(
    'interview starts (filing-service -> tax-engine)',
    first.status === 200,
    interview.slice(0, 70),
  );
  const answered = await browse(
    `${base}/api/v1/cases/${caseId}/answers/S1`,
    json({ value: ['employed'] }, 'PUT', csrfHeader),
  );
  step('S1 answered', answered.status === 200, `status=${answered.status}`);
  const next = await browse(`${base}/api/v1/cases/${caseId}/interview`);
  step('interview moved on after S1', next.status === 200 && (await next.text()) !== interview);

  // 6. sign-out
  const noCsrf = await browse(`${base}/api/v1/auth/logout`, { method: 'POST' });
  step('sign-out without the CSRF token is refused', noCsrf.status === 403);
  const out = await browse(`${base}/api/v1/auth/logout`, { method: 'POST', headers: csrfHeader });
  step('sign-out with the CSRF token works', out.status === 204);
  step('/me is refused after sign-out', (await browse(`${base}/api/v1/me`)).status === 401);
} finally {
  cleanup();
}
