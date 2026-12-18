/* global __VU */
import http from 'k6/http';
import { sleep } from 'k6';
import { BASE, FIRM_WRITES } from './config.js';
import { signInSession } from './session.js';
import { PNG, call, ok } from './api.js';

let session = null;

function think() {
  sleep(1 + Math.random() * 2);
}

function signIn(accounts) {
  http.cookieJar().clear(BASE);
  const a = accounts[(__VU - 1) % accounts.length];
  const s = signInSession(a.email, {
    password: a.password,
    totpSecret: a.totpSecret,
    ep: 'portal-signin',
  });
  session = s ? { csrf: s.csrf } : null;
  return session;
}

/** The first requested line that has not arrived yet: { requestId, itemId } or null. */
function openLine(res) {
  const requests = res.status === 200 ? res.json('items') || [] : [];
  for (const r of requests) {
    const line = (r.lines || []).find((l) => !l.received);
    if (line) return { requestId: r.id, itemId: line.id };
  }
  return null;
}

function uploadRequested(s, line) {
  const base = `/api/portal/v1/requests/${line.requestId}/items/${line.itemId}/upload`;
  const create = call('POST', base, s, 'portal-upload-create', {
    body: { fileName: 'load-sample.png', contentType: 'image/png', size: PNG.byteLength },
    expected: [200],
  });
  if (!ok(create, 'portal upload ticket 200')) return;
  const ticket = create.json();
  const put = http.put(ticket.uploadUrl, PNG, {
    headers: ticket.headers,
    tags: { ep: 'portal-upload-put' },
  });
  if (!ok(put, 'portal object store put 2xx', [200, 201, 204])) return;
  const done = call('POST', `${base}/complete`, s, 'portal-upload-complete', {
    body: { fileId: ticket.fileId },
    expected: [200],
  });
  ok(done, 'portal upload complete 200');
}

/** A firm's client: sign in, home, upload a requested document, approve what waits. */
export function portalJourney(accounts) {
  const s = signIn(accounts);
  if (!s) return;
  const home = call('GET', '/api/portal/v1/home', s, 'portal-home');
  ok(home, 'portal home 200');
  think();
  const requests = call('GET', '/api/portal/v1/requests', s, 'portal-requests');
  ok(requests, 'portal requests 200');
  if (!FIRM_WRITES) return;
  const line = openLine(requests);
  if (line) uploadRequested(s, line);
  think();
  const todos = home.status === 200 ? home.json('todos') || [] : [];
  const approval = todos.find((t) => t.kind === 'approve');
  if (!approval) return;
  const res = call('POST', `/api/portal/v1/approvals/${approval.id}`, s, 'portal-approve', {
    body: { answer: 'approve' },
    expected: [200, 409, 422],
  });
  ok(res, 'portal approve answered', [200, 409, 422]);
}
