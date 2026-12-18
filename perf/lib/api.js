import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import encoding from 'k6/encoding';
import { BASE } from './config.js';

// A 1x1 PNG: the "small synthetic file" of the upload journey. Nothing in it is personal data.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
export const PNG = encoding.b64decode(PNG_BASE64, 'std');

export const rateLimited = new Counter('rate_limited');
// 409 case_changed: two VUs of the pool share one account and so one case (README, "Limits of the model").
export const caseConflicts = new Counter('case_conflicts');

/** One call to the BFF with the session's CSRF header and a tag `ep` for the threshold groups. */
export function call(method, path, session, ep, extra) {
  const { body, headers: extraHeaders, expected } = extra || {};
  const headers = Object.assign({ 'X-CSRF-Token': session.csrf }, extraHeaders || {});
  // A JSON content type with an empty body is a 400 at the BFF, so it goes out only with a body.
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = http.request(
    method,
    `${BASE}${path}`,
    body === undefined ? null : JSON.stringify(body),
    {
      headers,
      tags: { ep },
      responseCallback: http.expectedStatuses(...(expected || [{ min: 200, max: 399 }])),
    },
  );
  if (res.status === 429) rateLimited.add(1);
  if (res.status === 409) caseConflicts.add(1);
  return res;
}

export function ok(res, name, statuses) {
  return check(res, { [name]: (r) => (statuses || [200]).includes(r.status) });
}

/** An answer of the type the question asks for, or undefined when this script does not know the type. */
export function answerFor(question) {
  const options = question.options || [];
  switch (question.type) {
    case 'SINGLE':
      return options.length ? options[0].value : undefined;
    case 'MULTI':
      return options.length ? [options[0].value] : undefined;
    case 'MONEY':
      return '1000.00';
    case 'NUMBER':
      return 1;
    case 'TEXT':
      return 'Synthetic';
    default:
      return undefined;
  }
}

/** Register the upload, PUT the bytes straight to the object store, and complete it (the client's order). */
export function uploadSample(session) {
  const create = call(
    'POST',
    `/api/v1/cases/${session.caseId}/documents`,
    session,
    'upload-create',
    {
      body: { contentType: 'image/png', size: PNG.byteLength, filename: 'load-sample.png' },
    },
  );
  if (!ok(create, 'upload ticket 201', [201])) return;
  const ticket = create.json();
  const put = http.put(ticket.uploadUrl, PNG, {
    headers: ticket.headers,
    tags: { ep: 'upload-put' },
  });
  if (!ok(put, 'object store put 2xx', [200, 201, 204])) return;
  const done = call(
    'POST',
    `/api/v1/cases/${session.caseId}/documents/${ticket.documentId}/complete`,
    session,
    'upload-complete',
  );
  ok(done, 'upload complete 202', [202]);
}
