import { beforeEach, describe, expect, it } from 'vitest';
import { AppHarness } from './appHarness.js';

const CASE = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';

/** Answers question S2 of the case with a fixed value; each call sends what `filing.next` holds back. */
function putAnswer(h: AppHarness, cookie: string, csrf: string) {
  return h.app.inject({
    method: 'PUT',
    url: `/api/v1/cases/${CASE}/answers/S2`,
    payload: { value: 'maybe' },
    headers: { cookie, 'x-csrf-token': csrf },
  });
}

function defineCaseAccessTests(h: AppHarness) {
  it('needs a session', async () => {
    for (const [method, url] of [
      ['POST', '/api/v1/cases'],
      ['GET', '/api/v1/cases'],
      ['GET', `/api/v1/cases/${CASE}/interview`],
      ['PUT', `/api/v1/cases/${CASE}/answers/S1`],
    ] as const) {
      const res = await h.app.inject({ method, url, payload: {} });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
    expect(h.filing.calls).toHaveLength(0);
  });

  it("calls filing-service with the session's access token, which the browser never sees", async () => {
    const { cookie, csrf } = await h.signedIn();
    h.filing.next = { status: 200, body: { id: CASE, taxYear: 2026 } };
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/v1/cases',
      payload: {},
      headers: { cookie, 'x-csrf-token': csrf },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(CASE);
    expect(h.filing.calls[0]).toMatchObject({
      op: 'createCase',
      token: 'access-for-c1',
      args: [{}],
    });
    expect(res.body).not.toContain('access-for');
  });

  it('creating a case and answering need the CSRF token', async () => {
    const { cookie } = await h.signedIn();
    const create = await h.app.inject({
      method: 'POST',
      url: '/api/v1/cases',
      payload: {},
      headers: { cookie },
    });
    expect(create.statusCode).toBe(403);
    const answer = await h.app.inject({
      method: 'PUT',
      url: `/api/v1/cases/${CASE}/answers/S1`,
      payload: { value: ['employed'] },
      headers: { cookie },
    });
    expect(answer.statusCode).toBe(403);
    expect(h.filing.calls).toHaveLength(0);
  });

  it('passes the answer, the key and If-Match through', async () => {
    const { cookie, csrf } = await h.signedIn();
    await h.app.inject({
      method: 'PUT',
      url: `/api/v1/cases/${CASE}/answers/S1`,
      payload: { value: ['employed', 'rent'] },
      headers: { cookie, 'x-csrf-token': csrf, 'if-match': '"3"' },
    });
    expect(h.filing.calls[0]!.args).toEqual([CASE, 'S1', ['employed', 'rent'], { ifMatch: '"3"' }]);
  });

  it("V35: a question's health mark and none values reach the client as the pack sends them", async () => {
    const { cookie } = await h.signedIn();
    const question = {
      key: 'L2',
      block: 'reliefs',
      type: 'SINGLE',
      text: { bg: 'Въпрос', en: 'Question' },
      options: [
        { value: 'yes', label: { bg: 'Да', en: 'Yes' } },
        { value: 'no', label: { bg: 'Не', en: 'No' } },
      ],
      dataCategory: 'health',
      noneValues: ['no'],
    };
    h.filing.next = {
      status: 200,
      body: {
        case: { id: CASE },
        step: { question, done: false },
        currentValue: null,
        answers: {},
      },
    };
    const res = await h.app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/interview`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<{ step: { question: unknown } }>().step.question).toMatchObject({
      dataCategory: 'health',
      noneValues: ['no'],
    });
  });
}

function defineCaseErrorTests(h: AppHarness) {
  it('keeps client error codes and hides server errors', async () => {
    const { cookie, csrf } = await h.signedIn();
    h.filing.next = { status: 400, body: { code: 'not_an_option', detail: 'internal detail' } };
    const bad = await putAnswer(h, cookie, csrf);
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code).toBe('not_an_option');
    expect(bad.body).not.toContain('internal detail');

    h.filing.next = { status: 409, body: { code: 'case_changed' } };
    expect((await putAnswer(h, cookie, csrf)).json().code).toBe('case_changed');

    // V13: a health answer without the health_data consent: the code reaches the client, which opens the consent step
    h.filing.next = { status: 403, body: { code: 'health_consent_required' } };
    const noConsent = await putAnswer(h, cookie, csrf);
    expect(noConsent.statusCode).toBe(403);
    expect(noConsent.json<{ code: string }>().code).toBe('health_consent_required');

    h.filing.next = { status: 404, body: { code: 'case_not_found' } };
    expect((await putAnswer(h, cookie, csrf)).statusCode).toBe(404);

    h.filing.next = { status: 500, body: { trace: 'java.lang.NullPointerException at ...' } };
    const boom = await putAnswer(h, cookie, csrf);
    expect(boom.statusCode).toBe(502);
    expect(boom.json().code).toBe('upstream_error');
    expect(boom.body).not.toContain('NullPointer');

    // an internal 401 means our token was refused: not the user's fault, and not a sign-out
    h.filing.next = { status: 401, body: { code: 'invalid_token' } };
    expect((await putAnswer(h, cookie, csrf)).statusCode).toBe(502);
  });

  it('rejects malformed case ids and question keys before calling anything', async () => {
    const { cookie, csrf } = await h.signedIn();
    const a = await h.app.inject({
      method: 'GET',
      url: '/api/v1/cases/not-a-uuid/interview',
      headers: { cookie },
    });
    expect(a.statusCode).toBe(404);
    const b = await h.app.inject({
      method: 'PUT',
      url: `/api/v1/cases/${CASE}/answers/bad%20key`,
      payload: { value: 1 },
      headers: { cookie, 'x-csrf-token': csrf },
    });
    expect(b.statusCode).toBe(404);
    expect(h.filing.calls).toHaveLength(0);
  });

  it('works with a bearer token from the mobile app, passing that token on', async () => {
    await h.app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/interview`,
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(h.filing.calls[0]).toMatchObject({ op: 'interview', token: 'access-mobile' });
  });

  it('forwards a valid at and drops an invalid one', async () => {
    const headers = { authorization: 'Bearer access-mobile' };
    await h.app.inject({ method: 'GET', url: `/api/v1/cases/${CASE}/interview?at=S2`, headers });
    await h.app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/interview?at=${encodeURIComponent('../x y')}`,
      headers,
    });
    await h.app.inject({ method: 'GET', url: `/api/v1/cases/${CASE}/interview`, headers });
    expect(h.filing.calls.map((c) => c.args)).toEqual([
      [CASE, 'S2'],
      [CASE, undefined],
      [CASE, undefined],
    ]);
  });
}

function defineCaseStepTests(h: AppHarness) {
  it('passes the outcome reason, the deciding question and the saved outcome through unchanged', async () => {
    const body = {
      case: {
        id: CASE,
        outcome: { key: 'abroad_pension', reason: 'handoff', questionKey: 'S6' },
      },
      step: {
        question: null,
        done: true,
        outcome: { key: 'abroad_pension', reason: 'handoff', needsReturn: true },
        outcomeQuestion: 'S6',
      },
      answers: {},
    };
    h.filing.next = { status: 200, body };
    const res = await h.app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/interview`,
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(res.json()).toEqual(body);
  });

  it('forwards view=block on the interview and on an answer, and drops other values', async () => {
    const headers = { authorization: 'Bearer access-mobile' };
    await h.app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/interview?view=block&at=S2`,
      headers,
    });
    await h.app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/interview?view=evil`,
      headers,
    });
    await h.app.inject({
      method: 'PUT',
      url: `/api/v1/cases/${CASE}/answers/S2?view=block`,
      headers,
      payload: { value: 'yes' },
    });
    await h.app.inject({
      method: 'PUT',
      url: `/api/v1/cases/${CASE}/answers/S2`,
      headers,
      payload: { value: 'yes' },
    });
    expect(h.filing.calls.map((c) => c.args)).toEqual([
      [CASE, 'S2', 'block'],
      [CASE, undefined],
      [CASE, 'S2', 'yes', { ifMatch: undefined, view: 'block' }],
      [CASE, 'S2', 'yes', { ifMatch: undefined }],
    ]);
  });

  it('passes the block page of the step through unchanged', async () => {
    const step = {
      question: { key: 'R2' },
      page: { block: 'rent', questions: [{ key: 'R1' }, { key: 'R2' }], values: { R1: '1' } },
    };
    h.filing.next = { status: 200, body: { step } };
    const res = await h.app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/interview?view=block`,
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(res.json().step).toEqual(step);
  });

  it('passes the guide lines of the question and the blocks through unchanged', async () => {
    const step = {
      question: { key: 'S1', guide: { bg: 'Ð—Ð´Ñ€Ð°Ð²ÐµÐ¹', en: 'Hello' } },
      blocks: [{ key: 'situation', state: 'current', guide: { bg: 'ÐŸÑŠÑ€Ð²Ð¾', en: 'First' } }],
    };
    h.filing.next = { status: 200, body: { step } };
    const res = await h.app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/interview`,
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(res.json().step).toEqual(step);
  });

  it('passes the outcome of the step through unchanged', async () => {
    const step = {
      question: null,
      done: true,
      outcome: {
        key: 'no_return_student',
        needsReturn: false,
        title: { bg: 'Ð¢', en: 'T' },
        text: { bg: 'Ð¢', en: 'T' },
        verify: true,
      },
    };
    h.filing.next = { status: 200, body: { step } };
    const res = await h.app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/interview`,
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(res.json().step).toEqual(step);
  });
}

describe('BFF session and sign-in', () => {
  const h = new AppHarness();

  beforeEach(async () => {
    await h.make();
  });

  describe('cases and the questionnaire', () => {
    defineCaseAccessTests(h);
    defineCaseErrorTests(h);
    defineCaseStepTests(h);
  });
});
