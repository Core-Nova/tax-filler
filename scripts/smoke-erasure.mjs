// Live check of account deletion and erasure across services (M14, I16), acting as the account owner:
// register a synthetic user (verification mail through Mailpit), sign in (public PKCE client), create a
// case, answer the first question, save details, upload a document, then DELETE /v1/users/me and wait until
// every expected service confirmed `user.erasure_completed`; finally check through each service's API,
// with the old token, that nothing of the user is returned.
//
// Usage: node scripts/smoke-erasure.mjs
// Needs: pnpm infra:up; identity-service :8081 and notification-service :8086 (mail). Optional, each
// skipped (and said so) when not running: tax-engine :8083, filing :8084, document API :8085 + worker,
// submission :8089. ERASURE_EXPECT=a,b limits the confirmations waited for. The confirmations
// are read from identity's database in the container (the admin API needs a
// staff sign-in with a second factor); notification-service has no API, so its message log is checked
// there too. Only synthetic data: a generated address and a made-up personal number.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { forwardPorts, trustLocalCa } from './cluster-access.mjs';
import { dockerArgv, linuxArgv } from './lib/linux-host.mjs';

// ERASURE_TARGET=cluster runs the same checks against the k3s cluster: every service and Mailpit is reached
// through `kubectl port-forward` started in the VM, tokens come from the public https address, and the
// databases are read with psql inside the postgres pod (taxfiller-data).
const cluster = process.env.ERASURE_TARGET === 'cluster';
if (cluster) {
  trustLocalCa(import.meta.url);
  await forwardPorts(
    [
      ['taxfiller', 'identity-service', 18081, 8081],
      ['taxfiller', 'tax-engine', 18083, 8083],
      ['taxfiller', 'filing-service', 18084, 8084],
      ['taxfiller', 'document-service', 18085, 8085],
      ['taxfiller', 'notification-service', 18086, 8086],
      ['taxfiller', 'submission-service', 18089, 8089],
      ['taxfiller-data', 'mailpit', 18025, 8025],
    ].map(([ns, svc, local, remote]) => ({ ns, svc, local, remote })),
  );
}
const local = (dev, port) => (cluster ? `http://127.0.0.1:${port}` : dev);

const url = {
  identity: process.env.IDENTITY_URL ?? local('http://localhost:8081', 18081),
  engine: process.env.TAX_ENGINE_URL ?? local('http://localhost:8083', 18083),
  filing: process.env.FILING_URL ?? local('http://localhost:8084', 18084),
  document: process.env.DOCUMENT_URL ?? local('http://localhost:8085', 18085),
  notification: process.env.NOTIFICATION_URL ?? local('http://localhost:8086', 18086),
  submission: process.env.SUBMISSION_URL ?? local('http://localhost:8089', 18089),
  mailpit: process.env.MAILPIT_URL ?? local('http://localhost:8025', 18025),
};
const pgContainer = process.env.PG_CONTAINER ?? 'taxfiller-postgres-1';
const clientId = 'taxfiller-mobile';
const redirectUri = 'http://localhost:8082/auth/callback';
const email = `erasure-${Date.now()}@example.test`;
const password = 'correct horse battery';
const waitSeconds = Number(process.env.ERASURE_WAIT_SECONDS ?? 90);

const step = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
  return ok;
};
const skip = (name, why) => console.log(`SKIP  ${name}  ${why}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function up(base, path) {
  try {
    const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(2000) });
    return res.status < 500;
  } catch {
    return false;
  }
}

function sql(db, user, query) {
  if (cluster) {
    // superuser over the local socket inside the pod (no password); the query goes in on stdin
    const run = `export KUBECONFIG=$HOME/.kube/config; kubectl -n taxfiller-data exec -i postgres-0 -- psql -U postgres -d ${db} -tA`;
    const [cmd, args] = linuxArgv(['bash', '-c', run]);
    return execFileSync(cmd, args, { input: query }).toString().trim();
  }
  const [cmd, args] = dockerArgv(['exec', '-e', 'PGPASSWORD=dev-service', pgContainer]);
  args.push('psql', '-h', 'localhost', '-U', user, '-d', db, '-tAc', query);
  return execFileSync(cmd, args).toString().trim();
}

// --- sign-up and sign-in --------------------------------------------------------------------
const jar = new Map();
async function browse(target, init = {}) {
  const headers = new Headers(init.headers ?? {});
  if (jar.size) headers.set('cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '));
  const res = await fetch(target, { ...init, headers, redirect: 'manual' });
  for (const sc of res.headers.getSetCookie()) {
    const [pair] = sc.split(';');
    const i = pair.indexOf('=');
    jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
  return res;
}

async function registerAndVerify() {
  const reg = await fetch(`${url.identity}/v1/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  step('register returns 202', reg.status === 202);
  let token;
  for (let i = 0; i < 60 && !token; i += 1) {
    const list = await fetch(
      `${url.mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    ).then((r) => r.json());
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = await fetch(`${url.mailpit}/api/v1/message/${id}`).then((r) => r.json());
      token = /token=([A-Za-z0-9_-]+)/.exec(msg.Text ?? '')?.[1];
    }
    if (!token) await sleep(250);
  }
  step('verification mail arrived in Mailpit', Boolean(token));
  const verify = await fetch(`${url.identity}/v1/users/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  step('address verified', verify.status === 204);
}

async function signIn() {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const authorize = new URL(`${url.identity}/oauth2/authorize`);
  Object.entries({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'openid',
    state: 'smoke',
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).forEach(([k, v]) => authorize.searchParams.set(k, v));
  const toLogin = await browse(authorize, { headers: { accept: 'text/html' } });
  const loginUrl = new URL(toLogin.headers.get('location'), authorize).toString();
  const page = await browse(loginUrl, { headers: { accept: 'text/html' } });
  const formCsrf = /name="_csrf"[^>]*value="([^"]+)"/.exec(await page.text())?.[1];
  const submit = await browse(loginUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: email, password, _csrf: formCsrf }).toString(),
  });
  const back = await browse(new URL(submit.headers.get('location'), loginUrl), {
    headers: { accept: 'text/html' },
  });
  const code = new URL(back.headers.get('location') ?? 'http://x/').searchParams.get('code');
  const tokens = await fetch(`${url.identity}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
    }).toString(),
  }).then((r) => r.json());
  step('signed in with the public PKCE client', Boolean(tokens.access_token));
  return tokens;
}

// --- data in every running service ----------------------------------------------------------
/** A made-up personal number with a valid checksum (not a real person: synthetic data only). */
function syntheticEgn() {
  const base = `9001${String(10 + Math.floor(Math.random() * 20))}${String(100 + Math.floor(Math.random() * 899))}`;
  const weights = [2, 4, 8, 5, 10, 9, 7, 3, 6];
  const sum = [...base].reduce((acc, d, i) => acc + Number(d) * weights[i], 0);
  return `${base}${(sum % 11) % 10}`;
}

async function createCaseData(api, running) {
  const created = await api('POST', `${url.filing}/v1/cases`, { taxYear: 2026 });
  const caseBody = await created.json();
  step('filing: case created', created.ok, caseBody.id);
  if (running.engine) await answerFirstQuestion(api, caseBody.id);
  else skip('filing: answer', 'tax-engine is not running');
  const details = await api('PUT', `${url.filing}/v1/cases/${caseBody.id}/details`, {
    firstName: 'Тест',
    lastName: 'Изтриване',
    egn: syntheticEgn(),
    address: 'гр. Примерград, ул. Тестова 1',
  });
  step('filing: details saved (encrypted fields)', details.ok, `status ${details.status}`);
  return caseBody.id;
}

async function answerFirstQuestion(api, caseId) {
  const step1 = await api('GET', `${url.filing}/v1/cases/${caseId}/interview`).then((r) =>
    r.json(),
  );
  const q = step1.question;
  const value =
    q?.options?.[0]?.value ?? q?.options?.[0]?.key ?? (q?.type === 'BOOLEAN' ? true : undefined);
  if (!q || value === undefined) return skip('filing: answer', 'no simple first question');
  const res = await api('PUT', `${url.filing}/v1/cases/${caseId}/answers/${q.key}`, { value });
  return step('filing: first question answered', res.ok, `${q.key} status ${res.status}`);
}

async function uploadDocument(api, caseId) {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
  const res = await api('POST', `${url.document}/v1/documents`, {
    caseId,
    taxYear: 2026,
    contentType: 'application/pdf',
    size: pdf.length,
    filename: 'synthetic.pdf',
  });
  const created = await res.json();
  if (!step('document: upload created', res.status === 201, created.documentId)) return undefined;
  const put = await fetch(created.uploadUrl, {
    method: 'PUT',
    body: pdf,
    headers: { 'content-type': 'application/pdf' },
  });
  step('document: bytes stored in S3', put.ok, `status ${put.status}`);
  return created.documentId;
}

async function tryPrepare(api, caseId) {
  const kase = await api('GET', `${url.filing}/v1/cases/${caseId}`).then((r) => r.json());
  const res = await api('POST', `${url.submission}/v1/preparations`, {
    caseId,
    caseVersion: kase.version,
  });
  if (res.status === 201 || res.status === 200) return step('submission: preparation stored', true);
  const body = await res.json().catch(() => ({}));
  return skip(
    'submission: preparation',
    `not preparable (${res.status} ${body.code ?? ''}); erasure still confirmed`,
  );
}

// --- erasure --------------------------------------------------------------------------------
async function waitForConfirmations(userId, expected) {
  let confirmed = [];
  for (let i = 0; i < waitSeconds; i += 1) {
    const rows = sql(
      'identity',
      'identity_svc',
      `select service from user_erasure where user_id = '${userId}' order by service`,
    );
    confirmed = rows ? rows.split('\n') : [];
    if (expected.every((s) => confirmed.includes(s))) break;
    await sleep(1000);
  }
  expected.forEach((s) => step(`confirmed by ${s}`, confirmed.includes(s)));
  return confirmed;
}

async function checkNothingLeft(api, userId, caseId, documentId, running) {
  if (running.filing) {
    const list = await api('GET', `${url.filing}/v1/cases`).then((r) => r.json());
    step('filing: no cases for the old token', Array.isArray(list) && list.length === 0);
    const one = await api('GET', `${url.filing}/v1/cases/${caseId}`);
    step('filing: the case is gone', one.status === 404, `status ${one.status}`);
  }
  if (running.document && documentId) {
    const doc = await api('GET', `${url.document}/v1/documents/${documentId}`);
    step('document: the document is gone', doc.status === 404, `status ${doc.status}`);
  }
  if (running.submission && caseId) {
    const preps = await api('GET', `${url.submission}/v1/preparations?caseId=${caseId}`);
    const body = await preps.json().catch(() => ({}));
    const items = body.preparations ?? body.items ?? body;
    step(
      'submission: no preparations',
      preps.status === 404 || (Array.isArray(items) && items.length === 0),
      `status ${preps.status}`,
    );
  }
  if (running.notification) {
    const rows = sql(
      'notification',
      'notification_svc',
      `select count(*) from message_log where recipient_user_id = '${userId}'`,
    );
    step('notification: message log empty (database)', rows === '0', rows);
  }
}

/** A request with the signed-in user's token and an optional JSON body. */
function apiCall(auth, method, target, body) {
  return fetch(target, {
    method,
    headers: { ...auth, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function main() {
  const running = {
    filing: await up(url.filing, '/actuator/health'),
    engine: await up(url.engine, '/actuator/health'),
    document: await up(url.document, '/health/live'),
    submission: await up(url.submission, '/actuator/health'),
    notification: await up(url.notification, '/actuator/health'),
  };
  if (!step('identity-service is up', await up(url.identity, '/actuator/health'))) return;
  Object.entries(running).forEach(([k, v]) => !v && skip(k, 'not running'));

  await registerAndVerify();
  const tokens = await signIn();
  const auth = { authorization: `Bearer ${tokens.access_token}` };
  const api = apiCall.bind(null, auth);
  const me = await api('GET', `${url.identity}/v1/users/me`).then((r) => r.json());
  const userId = me.id;

  const caseId = running.filing ? await createCaseData(api, running) : undefined;
  const documentId = running.document && caseId ? await uploadDocument(api, caseId) : undefined;
  if (running.submission && caseId) await tryPrepare(api, caseId);

  const wrong = await api('DELETE', `${url.identity}/v1/users/me`, {
    password: 'not the password at all',
  });
  step('wrong password refused', wrong.status === 403);
  const del = await api('DELETE', `${url.identity}/v1/users/me`, { password });
  step('DELETE /v1/users/me returns 202', del.status === 202);

  if (tokens.refresh_token) {
    const refresh = await fetch(`${url.identity}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
        client_id: clientId,
      }).toString(),
    });
    step(
      'refresh token no longer works',
      refresh.status === 400 || refresh.status === 401,
      `status ${refresh.status}`,
    );
  } else {
    skip(
      'refresh token',
      'the public client gets none (tested in AccountDeletionTest with the BFF client)',
    );
  }
  const gone = await api('GET', `${url.identity}/v1/users/me`);
  step('identity: the account is not found with the old token', gone.status === 404);
  const row = sql(
    'identity',
    'identity_svc',
    `select email || '|' || status from app_user where id = '${userId}'`,
  );
  step('identity: only a tombstone remains', row === `deleted:${userId}|deleted`, row);

  const expected = Object.entries({
    'filing-service': running.filing,
    'submission-service': running.submission,
    'document-service': running.document,
    'notification-service': running.notification,
  })
    .filter(([, on]) => on)
    .map(([name]) => name)
    .filter(
      (name) => !process.env.ERASURE_EXPECT || process.env.ERASURE_EXPECT.split(',').includes(name),
    );
  await waitForConfirmations(userId, expected);
  await checkNothingLeft(api, userId, caseId, documentId, running);
}

await main();
