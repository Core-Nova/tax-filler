/* global __VU */
// Journeys of perf/prod-vm.js (OP11). Read-only against the target except the registered user's own synthetic case.
import http from 'k6/http';
import { sleep } from 'k6';
import { BASE } from './config.js';
import { call, ok } from './api.js';
import { signInSession } from './session.js';

/** Anonymous reads: health, client flags, and the redirect that starts sign-in (BFF only, no identity form). */
export function anonJourney() {
  const base = { tags: { ep: 'health' } };
  ok(http.get(`${BASE}/api/v1/health`, base), 'health 200');
  ok(http.get(`${BASE}/api/v1/flags`, { tags: { ep: 'flags' } }), 'flags 200');
  const login = http.get(`${BASE}/api/v1/auth/login`, {
    redirects: 0,
    tags: { ep: 'login-form' },
    responseCallback: http.expectedStatuses(302),
  });
  ok(login, 'login redirect 302', [302]);
  sleep(1);
}

let session = null;

/** One VU is one browser: sign in once, then keep reading (the session lives as long as the VU). */
function ensure(email, opts, meUrl) {
  if (session) return session;
  http.cookieJar().clear(BASE);
  const s = signInSession(email, { ...opts, meUrl });
  session = s ? { csrf: s.csrf, caseId: null, me: s.me } : null;
  return session;
}

/** A registered synthetic user: home, a case, and a few questionnaire reads and answers (peak.js's questionnaire path). */
export function userJourney(pool, answerFor) {
  const s = ensure(pool[(__VU - 1) % pool.length], {}, '/api/v1/me');
  if (!s) return;
  ok(call('GET', '/api/v1/home', s, 'home'), 'home 200');
  if (!s.caseId) {
    const res = call('POST', '/api/v1/cases', s, 'case-create', { body: {} });
    if (ok(res, 'case 200', [200])) s.caseId = res.json('id');
  }
  if (!s.caseId) return;
  for (let i = 0; i < 3; i += 1) {
    sleep(1 + Math.random() * 2);
    const step = call('GET', `/api/v1/cases/${s.caseId}/interview`, s, 'interview');
    if (!ok(step, 'interview 200')) return;
    const question = step.json('step.question');
    const answer = question ? answerFor(question) : undefined;
    if (answer === undefined) return;
    const put = call('PUT', `/api/v1/cases/${s.caseId}/answers/${question.key}`, s, 'answer', {
      body: { value: answer },
      expected: [200, 409],
      headers: { 'If-Match': `"${step.json('case.version')}"` },
    });
    ok(put, 'answer 200 or 409', [200, 409]);
  }
}

/** A firm member's reads: Today, the client list and the first client's file. No writes. */
export function firmReadJourney(accounts) {
  const a = accounts[(__VU - 1) % accounts.length];
  const s = ensure(
    a.email,
    { password: a.password, totpSecret: a.totpSecret, ep: 'firm-signin' },
    '/api/firm/v1/me',
  );
  if (!s) return;
  ok(call('GET', '/api/firm/v1/today', s, 'firm-today'), 'today 200');
  sleep(1 + Math.random() * 2);
  const list = call('GET', '/api/firm/v1/clients?limit=20', s, 'firm-clients');
  ok(list, 'clients 200');
  const items = list.status === 200 ? list.json('items') : null;
  if (!items || !items.length) return;
  sleep(1);
  ok(
    call('GET', `/api/firm/v1/clients/${items[0].id}/overview`, s, 'firm-client-file'),
    'client file 200',
  );
  sleep(1);
  ok(call('GET', '/api/firm/v1/engagements?limit=20', s, 'firm-records'), 'records 200');
}
