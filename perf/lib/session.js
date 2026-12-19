import http from 'k6/http';
import { sleep } from 'k6';
import { BASE, MAILPIT, PASSWORD } from './config.js';
import { rateLimited } from './api.js';
import { totpNow } from './mfa.js';

// Test accounts: synthetic e-mail addresses on the reserved .test domain, no personal data.
export function syntheticEmail(i) {
  return `load-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}@example.test`;
}

function tokenFromMail(email) {
  const pattern = /verify-email\?token=([A-Za-z0-9_-]+)/;
  for (let i = 0; i < 60; i += 1) {
    const list = http.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`, {
      tags: { ep: 'setup' },
    });
    for (const m of list.json('messages') || []) {
      const msg = http.get(`${MAILPIT}/api/v1/message/${m.ID}`, { tags: { ep: 'setup' } });
      const found = pattern.exec(msg.json('Text') || '');
      if (found) return found[1];
    }
    sleep(0.5);
  }
  return null;
}

/** Registers one account and verifies the address from the mail Mailpit caught. Returns the e-mail or null. */
export function registerAccount(i) {
  const email = syntheticEmail(i);
  const reg = http.post(
    `${BASE}/api/v1/auth/register`,
    JSON.stringify({ email, password: PASSWORD, acceptTerms: true }),
    { headers: { 'Content-Type': 'application/json' }, tags: { ep: 'register' } },
  );
  if (reg.status !== 202) return null;
  const token = tokenFromMail(email);
  if (!token) return null;
  const ver = http.post(`${BASE}/api/v1/auth/verify-email`, JSON.stringify({ token }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { ep: 'setup' },
  });
  return ver.status === 204 ? email : null;
}

/**
 * Signs in through the real identity form (code flow with PKCE, as the browser does) so the VU's
 * cookie jar holds the session cookie. `opts`: `password`, `totpSecret` (second factor page), `meUrl` and the tag
 * group `ep` (default signin). Returns { csrf, me } from the me route, or null.
 */
export function signInSession(email, opts) {
  const o = opts || {};
  const ep = o.ep || 'signin';
  const form = http.get(`${BASE}/api/v1/auth/login`, { tags: { ep, name: 'login-form' } });
  const csrf = form.html().find('input[name="_csrf"]').attr('value');
  if (!csrf) return null;
  let login = http.post(
    form.url,
    { _csrf: csrf, username: email, password: o.password || PASSWORD },
    { tags: { ep, name: 'login-submit' } },
  );
  if (login.status === 429) rateLimited.add(1);
  if (login.status >= 400) return null;
  const otp = login.html().find('input[name="code"]');
  if (otp.size() > 0) {
    if (!o.totpSecret) return null;
    login = http.post(
      login.url,
      {
        _csrf: login.html().find('input[name="_csrf"]').attr('value'),
        code: totpNow(o.totpSecret),
      },
      { tags: { ep, name: 'login-otp' } },
    );
    if (login.status >= 400) return null;
  }
  const me = http.get(`${BASE}${o.meUrl || '/api/v1/me'}`, { tags: { ep, name: 'me' } });
  return me.status === 200 ? { csrf: me.json('csrfToken'), me: me.json() } : null;
}

/** The taxpayer journeys' sign-in: the CSRF token from GET /api/v1/me, or null. */
export function signIn(email) {
  const s = signInSession(email);
  return s ? s.csrf : null;
}
