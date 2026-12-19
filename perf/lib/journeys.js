/* global __VU */
import http from 'k6/http';
import { sleep } from 'k6';
import { BASE } from './config.js';
import { signIn } from './session.js';
import { answerFor, call, ok, uploadSample } from './api.js';

// One VU is one browser: its cookie jar and this session live as long as the VU does.
let session = null;

function pickEmail(pool) {
  return pool[(__VU - 1) % pool.length];
}

function ensureSession(pool, fresh) {
  if (session && !fresh) return session;
  if (fresh) http.cookieJar().clear(BASE);
  const csrf = signIn(pickEmail(pool));
  session = csrf ? { csrf, caseId: null } : null;
  return session;
}

function ensureCase(s) {
  if (s.caseId) return;
  const res = call('POST', '/api/v1/cases', s, 'case-create', { body: {} });
  if (ok(res, 'case 200', [200])) s.caseId = res.json('id');
}

/** Think time between screens: a person reads, so about 1 to 3 seconds. */
function think() {
  sleep(1 + Math.random() * 2);
}

export function signinJourney(pool) {
  const s = ensureSession(pool, true);
  if (!s) return;
  ok(call('GET', '/api/v1/home', s, 'home'), 'home 200');
}

export function questionnaireJourney(pool) {
  const s = ensureSession(pool, false);
  if (!s) return;
  ok(call('GET', '/api/v1/home', s, 'home'), 'home 200');
  ensureCase(s);
  think();
  for (let i = 0; i < 6; i += 1) {
    const step = call('GET', `/api/v1/cases/${s.caseId}/interview`, s, 'interview');
    if (!ok(step, 'interview 200')) return;
    const question = step.json('step.question');
    const answer = question ? answerFor(question) : undefined;
    if (answer === undefined) return;
    think();
    const put = call('PUT', `/api/v1/cases/${s.caseId}/answers/${question.key}`, s, 'answer', {
      body: { value: answer },
      expected: [200, 409],
      headers: { 'If-Match': `"${step.json('case.version')}"` },
    });
    ok(put, 'answer 200 or 409', [200, 409]);
  }
}

export function uploadJourney(pool) {
  const s = ensureSession(pool, false);
  if (!s) return;
  ensureCase(s);
  ok(call('GET', `/api/v1/cases/${s.caseId}/documents`, s, 'documents'), 'documents 200');
  think();
  uploadSample(s);
}

export function reviewJourney(pool) {
  const s = ensureSession(pool, false);
  if (!s) return;
  ensureCase(s);
  ok(call('GET', `/api/v1/cases/${s.caseId}/review`, s, 'review'), 'review 200');
}

/** The "to finish" screen and the prepare step. A synthetic case is rarely complete, so 409 and 422 are answers, not failures. */
export function finishJourney(pool) {
  const s = ensureSession(pool, false);
  if (!s) return;
  ensureCase(s);
  ok(call('GET', `/api/v1/cases/${s.caseId}/missing`, s, 'missing'), 'missing 200');
  think();
  const review = call('GET', `/api/v1/cases/${s.caseId}/review`, s, 'review');
  if (!ok(review, 'review 200')) return;
  // The case version for If-Match comes from the interview read, as the answers do.
  const step = call('GET', `/api/v1/cases/${s.caseId}/interview`, s, 'interview');
  if (!ok(step, 'interview 200')) return;
  const prepare = call('POST', `/api/v1/cases/${s.caseId}/prepare`, s, 'prepare', {
    body: { acknowledged: [] },
    expected: [200, 409, 422],
    headers: { 'If-Match': `"${step.json('case.version')}"` },
  });
  ok(prepare, 'prepare answered', [200, 409, 422]);
}
