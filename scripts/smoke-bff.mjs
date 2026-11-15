// Live end-to-end sign-in through the BFF against the real identity-service, acting as a browser.
// Needs: pnpm infra:up, identity-service on :8081, BFF on :8080.
const bff = process.env.BFF_URL ?? 'http://localhost:8080';
const mailpit = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const email = `smoke-${Date.now()}@example.test`;
const password = 'correct horse battery';

const step = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
};

/** Minimal cookie jar per host, enough for this flow. */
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
    // behave like a browser: a __Host- cookie without Secure, or a Secure cookie over plain
    // http on a non-local host, is dropped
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
const json = (body) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

// 1. register and verify through the BFF
const reg = await browse(`${bff}/api/v1/auth/register`, json({ email, password }));
step('register through the BFF', reg.status === 202);

let token;
for (let i = 0; i < 20 && !token; i += 1) {
  const list = await fetch(
    `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
  ).then((r) => r.json());
  const id = list.messages?.[0]?.ID;
  if (id) {
    const msg = await fetch(`${mailpit}/api/v1/message/${id}`).then((r) => r.json());
    token = /token=([A-Za-z0-9_-]+)/.exec(msg.Text ?? '')?.[1];
  }
  if (!token) await new Promise((r) => setTimeout(r, 250));
}
step('verification mail arrived', Boolean(token));
const ver = await browse(`${bff}/api/v1/auth/verify-email`, json({ token }));
step('verify email through the BFF', ver.status === 204);

// 2. not signed in yet
step('/me is refused before sign-in', (await browse(`${bff}/api/v1/me`)).status === 401);

// 3. sign-in: BFF -> identity authorize -> login form -> back to authorize -> BFF callback
const start = await browse(`${bff}/api/v1/auth/login`);
const authorizeUrl = start.headers.get('location');
step(
  'BFF redirects to the identity service',
  start.status === 302 && /oauth2\/authorize/.test(authorizeUrl ?? ''),
);
step('authorize request carries PKCE', /code_challenge_method=S256/.test(authorizeUrl ?? ''));

const toLogin = await browse(authorizeUrl, { headers: { accept: 'text/html' } });
const loginUrl = new URL(toLogin.headers.get('location'), authorizeUrl).toString();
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

const consent = await browse(afterLogin, { headers: { accept: 'text/html' } });
const callbackUrl = consent.headers.get('location');
step(
  'identity redirects back to the BFF with a code',
  /\/api\/v1\/auth\/callback\?code=/.test(callbackUrl ?? ''),
);

const cb = await browse(callbackUrl);
step('BFF completes sign-in', cb.status === 302, cb.headers.get('location') ?? '');

// 4. the session cookie
const sessionCookie =
  rawSetCookies.findLast((c) => /^(__Host-)?tf_session=/.test(c.value))?.value ?? '';
step('session cookie is HttpOnly', /httponly/i.test(sessionCookie));
step('session cookie is SameSite=Lax', /samesite=lax/i.test(sessionCookie));
step(
  'session cookie has path / and no domain',
  /path=\//i.test(sessionCookie) && !/domain=/i.test(sessionCookie),
);
step('cookie value is an opaque id, not a token', !/eyJ/.test(sessionCookie));

// 5. signed in
const me = await browse(`${bff}/api/v1/me`);
const body = await me.json();
step(
  '/me returns the signed-in user',
  me.status === 200 && body.via === 'cookie',
  `roles=${body.roles}`,
);
step('role is TAX_USER', Array.isArray(body.roles) && body.roles.includes('TAX_USER'));
step('no token leaks to the browser', !JSON.stringify(body).includes('eyJ'));

// 6. CSRF and sign-out
const noCsrf = await browse(`${bff}/api/v1/auth/logout`, { method: 'POST' });
step('sign-out without the CSRF token is refused', noCsrf.status === 403);
const out = await browse(`${bff}/api/v1/auth/logout`, {
  method: 'POST',
  headers: { 'x-csrf-token': body.csrfToken },
});
step('sign-out with the CSRF token works', out.status === 204);
step('/me is refused after sign-out', (await browse(`${bff}/api/v1/me`)).status === 401);
