// Live check of the documents chain in development, acting as the browser:
// sign up and sign in through the BFF, answer the opening questions as an employee, ask which
// documents are needed, upload a synthetic employer certificate straight to S3, let the scanner
// read it, read the proposal with labels, confirm it, and check the confirmed items count.
// Needs: pnpm infra:up; identity 8081, BFF 8080, tax-engine 8083, filing 8084, document API 8085
// and the document worker running; a sample PDF path as the first argument.
import { readFileSync } from 'node:fs';
import { forwardMailpit, trustLocalCa } from './cluster-access.mjs';

// Against the k3s cluster: BFF_URL=https://taxfiller.localhost (the local CA is trusted and Mailpit is reached
// through a port-forward the script starts, unless MAILPIT_URL is set); the sample must be uploadable through
// the public S3 host (https://s3.taxfiller.localhost), as the browser does.
const bff = process.env.BFF_URL ?? 'http://localhost:8080';
const cluster = bff.startsWith('https://');
if (cluster) trustLocalCa(import.meta.url);
const mailpit =
  process.env.MAILPIT_URL ?? (cluster ? await forwardMailpit() : 'http://localhost:8025');
const samplePath = process.argv[2];
if (!samplePath) {
  console.error('usage: node scripts/smoke-documents.mjs <sample.pdf>');
  process.exit(2);
}
const email = `docs-${Date.now()}@example.test`;
const password = 'correct horse battery';
const step = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
  return ok;
};

const jars = new Map();
async function browse(url, init = {}) {
  const u = new URL(url);
  const jar = jars.get(u.host) ?? new Map();
  jars.set(u.host, jar);
  const headers = new Headers(init.headers ?? {});
  if (jar.size) headers.set('cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '));
  const res = await fetch(u, { ...init, headers, redirect: 'manual' });
  for (const sc of res.headers.getSetCookie()) {
    const [pair] = sc.split(';');
    const i = pair.indexOf('=');
    const name = pair.slice(0, i).trim();
    const value = pair.slice(i + 1).trim();
    if (value === '' || /max-age=0/i.test(sc)) jar.delete(name);
    else jar.set(name, value);
  }
  return res;
}
let csrf;
const send = (method, path, body, extra = {}) =>
  browse(`${bff}${path}`, {
    method,
    headers: {
      // like the app's API client: a content type only when there is a body
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
      ...extra,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

// --- account and sign-in -------------------------------------------------------------------
await send('POST', '/api/v1/auth/register', { email, password });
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
await send('POST', '/api/v1/auth/verify-email', { token });
const start = await browse(`${bff}/api/v1/auth/login`);
const authorizeUrl = start.headers.get('location');
const toLogin = await browse(authorizeUrl, { headers: { accept: 'text/html' } });
const loginUrl = new URL(toLogin.headers.get('location'), authorizeUrl).toString();
const page = await browse(loginUrl, { headers: { accept: 'text/html' } });
const formCsrf = /name="_csrf"[^>]*value="([^"]+)"/.exec(await page.text())?.[1];
const submit = await browse(loginUrl, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ username: email, password, _csrf: formCsrf }).toString(),
});
const again = await browse(new URL(submit.headers.get('location'), loginUrl).toString(), {
  headers: { accept: 'text/html' },
});
await browse(again.headers.get('location'));
const me = await (await browse(`${bff}/api/v1/me`)).json();
csrf = me.csrfToken;
step('signed in', Boolean(csrf));

// --- case and answers: an employee with one employer ----------------------------------------
const kase = await (await send('POST', '/api/v1/cases', { taxYear: 2026 })).json();
let version = kase.version;
for (const [key, value] of [
  ['S1', ['employed']],
  ['S2', 'yes'],
  ['E1', '1'],
]) {
  const r = await send(
    'PUT',
    `/api/v1/cases/${kase.id}/answers/${key}`,
    { value },
    {
      'if-match': `"${version}"`,
    },
  );
  const body = await r.json();
  version = body.case?.version ?? version;
  if (!step(`answer ${key}`, r.status === 200, `status=${r.status}`)) process.exit(1);
}

// --- which documents -------------------------------------------------------------------------
const docs = await (await send('GET', `/api/v1/cases/${kase.id}/documents`)).json();
const employer = docs.required?.find((d) => d.docType === 'sb_45_1');
step(
  'employer certificate is required, once',
  employer?.required === true && employer?.count === 1,
);
step('documents answer is complete (not partial)', docs.partial !== true);

// --- upload straight to storage ----------------------------------------------------------------
const bytes = readFileSync(samplePath);
const created = await send('POST', `/api/v1/cases/${kase.id}/documents`, {
  docTypeHint: 'sb_45_1',
  contentType: 'application/pdf',
  size: bytes.length,
  filename: 'certificate.pdf',
});
const upload = await created.json();
step(
  'upload address issued',
  created.status === 201 || created.status === 200,
  `status=${created.status}`,
);
const put = await fetch(upload.uploadUrl, {
  method: upload.method ?? 'PUT',
  headers: upload.headers ?? { 'content-type': 'application/pdf' },
  body: bytes,
});
step('file stored in S3 directly (not through the BFF)', put.ok, `status=${put.status}`);
const done = await send('POST', `/api/v1/cases/${kase.id}/documents/${upload.documentId}/complete`);
step(
  'upload completed and queued',
  done.status === 202 || done.status === 200,
  `status=${done.status}`,
);

// --- wait for the scanner and the proposal -----------------------------------------------------
let doc;
for (let i = 0; i < 60; i += 1) {
  doc = await (await send('GET', `/api/v1/cases/${kase.id}/documents/${upload.documentId}`)).json();
  if (['done', 'needs_review', 'failed', 'unknown', 'rejected'].includes(doc.status)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
step(
  'scanner read the document',
  ['done', 'needs_review'].includes(doc.status),
  `status=${doc.status} type=${doc.docType}`,
);
step('identified as an employer certificate', doc.docType === 'sb_45_1');

let proposal;
for (let i = 0; i < 20; i += 1) {
  const r = await send('GET', `/api/v1/cases/${kase.id}/proposals/${upload.documentId}`);
  if (r.status === 200) {
    proposal = await r.json();
    if (proposal.fields?.some((f) => f.value)) break;
  }
  await new Promise((r) => setTimeout(r, 1000));
}
const withValue = proposal?.fields?.filter((f) => f.value) ?? [];
step('filing-service received the proposal', withValue.length > 0, `${withValue.length} values`);
step(
  'labels in Bulgarian',
  proposal?.fields?.every((f) => /[А-Яа-я]/.test(f.label?.bg ?? '')) === true,
);

const image = await send(
  'GET',
  `/api/v1/cases/${kase.id}/documents/${upload.documentId}/pages/0.png`,
);
step(
  'page image served for the check screen',
  image.status === 200 && image.headers.get('content-type') === 'image/png',
);

// --- confirm -----------------------------------------------------------------------------------
const fields = Object.fromEntries(withValue.map((f) => [f.key, f.value]));
const current = await (await send('GET', `/api/v1/cases/${kase.id}`)).json();
const confirm = await send(
  'POST',
  `/api/v1/cases/${kase.id}/proposals/${upload.documentId}/confirm`,
  { fields },
  { 'if-match': `"${current.version}"` },
);
const confirmed = await confirm.json();
step('values confirmed into the case', confirm.status === 200, `items=${confirmed.items?.length}`);
const twice = await send(
  'POST',
  `/api/v1/cases/${kase.id}/proposals/${upload.documentId}/confirm`,
  { fields },
);
step('a proposal cannot be confirmed twice', twice.status === 409);
