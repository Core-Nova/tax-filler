/* global __VU */
import http from 'k6/http';
import { sleep } from 'k6';
import { BASE, FIRM_WRITES } from './config.js';
import { signInSession } from './session.js';
import { call, ok } from './api.js';

let session = null;

/** Think time between screens: an accountant reads, about 1 to 3 seconds. */
function think() {
  sleep(1 + Math.random() * 2);
}

const idem = () => ({
  'Idempotency-Key': `${__VU}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
});

function signIn(accounts) {
  http.cookieJar().clear(BASE);
  const a = accounts[(__VU - 1) % accounts.length];
  const s = signInSession(a.email, {
    password: a.password,
    totpSecret: a.totpSecret,
    ep: 'firm-signin',
    meUrl: '/api/firm/v1/me',
  });
  session = s ? { csrf: s.csrf, memberId: s.me.memberId } : null;
  return session;
}

/** The id of the first record of a list answer, or null. */
function firstId(res) {
  const items = res.status === 200 ? res.json('items') : null;
  return items && items.length ? items[0].id : null;
}

function readClient(s) {
  const list = call('GET', '/api/firm/v1/clients?limit=20', s, 'firm-clients');
  ok(list, 'clients 200');
  const clientId = firstId(list);
  if (!clientId) return null;
  think();
  ok(
    call('GET', `/api/firm/v1/clients/${clientId}/overview`, s, 'firm-client-file'),
    'client file 200',
  );
  return clientId;
}

/** A records list the way the "Records" screen opens it (pass-through to the owning service). */
function readRecords(s) {
  ok(call('GET', '/api/firm/v1/engagements?limit=20', s, 'firm-records'), 'records 200');
}

function readInbox(s) {
  const threads = call('GET', '/api/firm/v1/threads?limit=20', s, 'firm-inbox');
  ok(threads, 'inbox 200');
  const threadId = firstId(threads);
  if (!threadId) return;
  think();
  ok(
    call('GET', `/api/firm/v1/messages?thread=${threadId}&limit=50`, s, 'firm-thread'),
    'thread 200',
  );
}

function logTime(s, clientId) {
  const date = new Date().toISOString().slice(0, 10);
  const res = call('POST', '/api/firm/v1/time-entries', s, 'firm-time-log', {
    body: { memberId: s.memberId, date, minutes: 15, ...(clientId ? { clientId } : {}) },
    headers: idem(),
    expected: [201],
  });
  ok(res, 'time entry 201', [201]);
}

function issueInvoice(s, clientId) {
  const now = new Date();
  const period = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const draft = call('POST', '/api/firm/v1/invoices', s, 'firm-invoice-draft', {
    body: {
      clientId,
      period,
      lines: [{ description: 'Load test line', quantity: '1', unitPrice: '10.00', vatRate: '20' }],
    },
    headers: idem(),
    expected: [201],
  });
  if (!ok(draft, 'invoice draft 201', [201])) return;
  const issued = call(
    'POST',
    `/api/firm/v1/invoices/${draft.json('id')}/transitions`,
    s,
    'firm-invoice-issue',
    {
      body: { to: 'issued' },
      headers: { 'If-Match': `"${draft.json('version')}"` },
    },
  );
  ok(issued, 'invoice issued 200');
}

/** An accountant's day, condensed: sign in, Today, a client and its file, the inbox, a time entry and an invoice. */
export function firmDayJourney(accounts) {
  const s = signIn(accounts);
  if (!s) return;
  ok(call('GET', '/api/firm/v1/today', s, 'firm-today'), 'today 200');
  think();
  const clientId = readClient(s);
  think();
  readRecords(s);
  think();
  readInbox(s);
  if (!FIRM_WRITES) return;
  think();
  logTime(s, clientId);
  if (clientId) issueInvoice(s, clientId);
}
