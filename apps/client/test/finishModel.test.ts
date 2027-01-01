import { Synthetic } from '@taxfiller/test-data';
import { describe, expect, it } from 'vitest';
import { Api, ApiError } from '../src/api/client';
import { nextAfter } from '../src/features/finish/api/loaders';
import { runApprove, runPrepare } from '../src/features/finish/api/prepare';
import {
  fieldForKey,
  loadForm,
  serverErrors,
  toPutBody,
  validateForm,
} from '../src/features/finish/model/details';
import { formatMoney } from '../src/features/finish/model/money';
import { allAcknowledged, canSubmit, toggleTicked } from '../src/features/finish/model/review';
import { finishRoute, hrefFor } from '../src/features/finish/model/targets';
import type { DetailsResponse, PrepareResult } from '../src/api/finishTypes';
import { isBulgarianIban, isValidEgn, isValidIban } from '../src/features/finish/model/validators';
import { allMessages as messages } from './support/allMessages';
import { CASE, reviewOf } from './finishFixtures';

const person = new Synthetic(3).person();

function resp(over: Partial<DetailsResponse> = {}): DetailsResponse {
  return { case: CASE, stored: { details: {} }, suggested: null, ...over };
}

describe('validators', () => {
  it('accepts a synthetic EGN and IBAN and refuses a changed digit', () => {
    expect(isValidEgn(person.egn)).toBe(true);
    const wrong = person.egn.slice(0, 9) + String((Number(person.egn[9]) + 1) % 10);
    expect(isValidEgn(wrong)).toBe(false);
    expect(isValidEgn('123')).toBe(false);
    expect(isValidIban(person.iban)).toBe(true);
    expect(isBulgarianIban(person.iban)).toBe(true);
    // test-quality: synthetic the published IBAN test vector, valid by checksum on purpose (a checksum test needs one that passes)
    expect(isBulgarianIban('DE89370400440532013000')).toBe(false);
    // test-quality: synthetic the published IBAN test vector, valid by checksum on purpose (a checksum test needs one that passes)
    expect(isValidIban('DE89370400440532013000')).toBe(true);
  });
});

describe('details form model', () => {
  it('shows what is stored, and does not prefill over it', () => {
    const loaded = loadForm(
      resp({
        stored: { firstName: 'Тест', egn: '******1234', details: { 'children.count': '2' } },
        suggested: { firstName: 'Друго', details: {} },
      }),
    );
    expect(loaded.form.firstName).toBe('Тест');
    expect(loaded.prefilled).toBe(false);
    expect(loaded.maskedEgn).toBe('******1234');
  });

  it('prefills from the suggestions when nothing is stored, leaving a masked number out', () => {
    const loaded = loadForm(
      resp({
        suggested: {
          firstName: person.firstName,
          egn: '******1234',
          iban: person.iban,
          details: {},
        },
      }),
    );
    expect(loaded.prefilled).toBe(true);
    expect(loaded.form.firstName).toBe(person.firstName);
    expect(loaded.form.iban).toBe(person.iban);
    expect(loaded.form.egn).toBe('');
  });

  it('sends the masked number back unchanged, blank as null, and the details untouched', () => {
    const loaded = loadForm(
      resp({
        stored: {
          firstName: ' Тест ',
          egn: '******1234',
          details: { 'children.count': '2', 'relief.home_repair': '150.50' },
        },
      }),
    );
    const body = toPutBody(loaded.form, loaded);
    expect(body.egn).toBe('******1234');
    expect(body.firstName).toBe('Тест');
    expect(body.middleName).toBeNull();
    expect(body.iban).toBeNull();
    expect(body.details).toEqual({ 'children.count': '2', 'relief.home_repair': '150.50' });
    expect(body.taxResidence).toBeNull();
    expect(body.children).toEqual([]);
  });

  it('echoes the tax residence and the children of forms 2005 and 2006 unchanged, masked numbers included', () => {
    const child = {
      firstName: 'Дете',
      lastName: 'Тестово',
      personalId: '******1234',
      residence: 'BG',
      role: 'parent',
      notInStateCare: true,
      disabled: false,
    };
    const loaded = loadForm(
      resp({
        stored: { details: { 'children.count': '1' }, taxResidence: 'BG', children: [child] },
      }),
    );
    const body = toPutBody(loaded.form, loaded);
    expect(body.taxResidence).toBe('BG');
    expect(body.children).toEqual([child]);
    expect(body.details).toEqual({ 'children.count': '1' });
  });

  it('checks the shape of the number and the account, and leaves a kept mask alone', () => {
    const empty = loadForm(resp()).form;
    expect(validateForm({ ...empty, egn: person.egn, iban: person.iban }, '')).toEqual({});
    expect(validateForm({ ...empty, egn: '1234567890' }, '').egn).toBe('invalid_egn');
    expect(validateForm({ ...empty, egn: '******1234' }, '******1234')).toEqual({});
    expect(validateForm({ ...empty, egn: '******1234' }, '').egn).toBe('invalid_egn');
    expect(validateForm({ ...empty, iban: 'BG00 nonsense' }, '').iban).toBe('invalid_iban');
    // test-quality: synthetic the published IBAN test vector, valid by checksum on purpose (a checksum test needs one that passes)
    expect(validateForm({ ...empty, iban: 'DE89 3704 0044 0532 0130 00' }, '').iban).toBe(
      'iban_not_bulgarian',
    );
    expect(validateForm(empty, '')).toEqual({});
  });

  it('keeps the field errors of the server and drops the ones for other screens', () => {
    expect(
      serverErrors([
        { field: 'egn', code: 'invalid_egn' },
        { field: 'details.children.count', code: 'invalid_count' },
      ]),
    ).toEqual({ egn: 'invalid_egn' });
    expect(serverErrors(undefined)).toEqual({});
  });

  it('maps a details key to its field, name to the first name', () => {
    expect(fieldForKey('name')).toBe('firstName');
    expect(fieldForKey('iban')).toBe('iban');
    expect(fieldForKey('children.count')).toBeNull();
    expect(fieldForKey(undefined)).toBeNull();
  });
});

function missingApi(missing: unknown[]) {
  return { missing: async () => ({ case: CASE, missing }) };
}

describe('money and places', () => {
  it('formats the engine text for the currency, without arithmetic', () => {
    expect(formatMoney('1234.50', 'EUR', 'bg')).toBe('1 234,50 €');
    expect(formatMoney('1234.50', 'BGN', 'bg')).toBe('1 234,50 лв.');
    expect(formatMoney('1234.50', 'EUR', 'en')).toBe('1,234.50 €');
    expect(formatMoney('0.05', 'EUR', 'bg')).toBe('0,05 €');
    expect(formatMoney('99999999999999999.99', 'EUR', 'bg')).toBe('99 999 999 999 999 999,99 €');
  });

  it('turns an edit target into its route', () => {
    expect(hrefFor({ screen: 'interview', key: 'R3' })).toBe('/interview/R3');
    expect(hrefFor({ screen: 'documents', key: 'sb_45_1' })).toBe('/documents?focus=sb_45_1');
    expect(hrefFor({ screen: 'details', key: 'iban' })).toBe('/details?focus=iban');
  });

  it('continues to the to-finish list while something is missing, else to the review', async () => {
    expect(finishRoute(2)).toBe('/finish');
    expect(finishRoute(0)).toBe('/review');
    expect(await nextAfter(missingApi([{}]) as never, 'c1')).toBe('/finish');
    expect(await nextAfter(missingApi([]) as never, 'c1')).toBe('/review');
    const down = {
      missing: async () => {
        throw new ApiError(0, 'network');
      },
    };
    expect(await nextAfter(down as never, 'c1')).toBe('/finish');
  });
});

describe('review gating and prepare', () => {
  it('needs every required warning ticked and the server to allow it', () => {
    const review = reviewOf();
    expect(canSubmit(review, [])).toBe(false);
    expect(canSubmit(review, ['w1'])).toBe(false);
    expect(canSubmit(review, ['w1', 'w2'])).toBe(true);
    expect(canSubmit(reviewOf({ canPrepare: false }), ['w1', 'w2'])).toBe(false);
    expect(canSubmit(reviewOf({ warnings: [] }), [])).toBe(true);
    expect(allAcknowledged(review, ['w2', 'w1'])).toBe(true);
    expect(toggleTicked(['w1'], 'w2')).toEqual(['w1', 'w2']);
    expect(toggleTicked(['w1', 'w2'], 'w1')).toEqual(['w2']);
  });

  it('sends the version of the review and only the ticked codes of warnings that need one', async () => {
    const calls: unknown[][] = [];
    const result: PrepareResult = {
      case: { ...CASE, status: 'prepared' },
      preparation: { id: 'p1', caseId: 'c1', caseVersion: 4, createdAt: '2026-11-17T10:00:00Z' },
    };
    const api = {
      prepare: async (...args: unknown[]) => {
        calls.push(args);
        return result;
      },
    };
    const outcome = await runPrepare(api as never, reviewOf(), ['w1', 'w2', 'stray']);
    expect(outcome).toEqual({ ok: true, result });
    expect(calls).toEqual([['c1', 4, ['w1', 'w2']]]);
  });

  it('returns the code of a failure, with the warning codes still open', async () => {
    const api = {
      prepare: async () => {
        throw new ApiError(409, 'warnings_not_acknowledged', 'r1', [], ['w2']);
      },
    };
    expect(await runPrepare(api as never, reviewOf(), ['w1'])).toEqual({
      ok: false,
      code: 'warnings_not_acknowledged',
      codes: ['w2'],
    });
    const broken = {
      prepare: async () => {
        throw new Error('boom');
      },
    };
    expect(await runPrepare(broken as never, reviewOf(), [])).toMatchObject({
      ok: false,
      code: 'generic',
    });
  });

  it('approves the reviewed version and turns a refusal into its code (PV11)', async () => {
    const calls: unknown[][] = [];
    const api = {
      approve: async (...args: unknown[]) => {
        calls.push(args);
        return { ...CASE, status: 'approved' };
      },
    };
    expect(await runApprove(api, reviewOf())).toEqual({ ok: true });
    expect(calls).toEqual([['c1', 4]]);
    const refused = {
      approve: async () => {
        throw new ApiError(403, 'owner_in_person_required', 'r1', [], []);
      },
    };
    expect(await runApprove(refused, reviewOf())).toEqual({
      ok: false,
      code: 'owner_in_person_required',
    });
    const broken = {
      approve: async () => {
        throw new Error('boom');
      },
    };
    expect(await runApprove(broken, reviewOf())).toEqual({ ok: false, code: 'generic' });
  });
});

function fakeApi(status: number, body: unknown) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { api: new Api({ baseUrl: 'http://bff', fetchImpl }), seen };
}

describe('api calls of the finish screens', () => {
  it('asks for the whole number only with reveal, and sends If-Match with the version', async () => {
    const { api, seen } = fakeApi(200, { case: CASE, stored: { details: {} } });
    await api.details('c1', true);
    await api.details('c1');
    await api.putDetails('c1', toPutBody(loadForm(resp()).form, { extra: {} }), 4);
    expect(seen[0]?.url).toBe('http://bff/api/v1/cases/c1/details?reveal=egn');
    expect(seen[1]?.url).toBe('http://bff/api/v1/cases/c1/details');
    const put = seen[2]!;
    expect(put.init.method).toBe('PUT');
    expect((put.init.headers as Record<string, string>)['if-match']).toBe('"4"');
  });

  it('keeps the per-field errors and the warning codes of a problem answer', async () => {
    const { api } = fakeApi(400, {
      code: 'validation_failed',
      errors: [{ field: 'iban', code: 'invalid_iban' }],
      codes: ['w1'],
    });
    const error = await api
      .putDetails('c1', toPutBody(loadForm(resp()).form, { extra: {} }), 4)
      .catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.errors).toEqual([{ field: 'iban', code: 'invalid_iban' }]);
    expect(error.codes).toEqual(['w1']);
  });

  it('builds the PDF address, inline or as a download', () => {
    const { api } = fakeApi(200, {});
    expect(api.preparedPdfUrl('c1', 'p1', false)).toBe(
      'http://bff/api/v1/cases/c1/preparations/p1/form.pdf',
    );
    expect(api.preparedPdfUrl('c1', 'p1', true)).toBe(
      'http://bff/api/v1/cases/c1/preparations/p1/form.pdf?inline=1',
    );
  });

  it('has the copy of the design in both languages', () => {
    const bg = messages.bg;
    const en = messages.en;
    expect(bg['review.prepare']).toBe('Подготви декларацията');
    expect(bg['prepared.notFiled']).toBe('Тя не е подадена в НАП.');
    expect(bg['details.address']).toBe('Постоянен адрес');
    expect(en['review.ack']).toBe('I have seen this');
    expect(en['finish.title']).toBe('To finish');
    for (const key of Object.keys(bg)) expect(Object.keys(en)).toContain(key);
  });
});
