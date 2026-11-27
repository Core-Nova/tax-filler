// @vitest-environment jsdom
import { Synthetic } from '@taxfiller/test-data';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DetailsScreen } from '../src/features/finish/components/Screens';
import {
  type HomeForm,
  type SpouseForm,
  emptyHome,
  emptySpouse,
  homeBody,
  reliefContext,
  serverReliefErrors,
  showHome,
  showSpouse,
  spouseBody,
  validateHome,
  validateSpouse,
} from '../src/features/finish/model/reliefParties';
import type { HomeAddressFields, SpouseFields } from '../src/features/finish/model/types';
import { messages } from '../src/i18n/messages';
import { lnchCheckDigit } from '../src/interview/identifiers';
import { CASE } from './finishFixtures';
import { renderDom } from './dom';

// DX20: the spouse (Appendix 10 Part V т. 6) and the repaired home's address (Part VIII т. 3) on Your details.

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

const synthetic = new Synthetic(21);
const EGN = synthetic.egn(new Date(Date.UTC(1990, 5, 15)), true);
const LNCH_BODY = '987654321';
const LNCH = `${LNCH_BODY}${lnchCheckDigit(LNCH_BODY)}`;
const mask = (id: string) => `${'*'.repeat(6)}${id.slice(-4)}`;

interface Call {
  method: string;
  path: string;
  body: unknown;
}
type Reply = { status: number; body?: unknown };

let calls: Call[];
let replies: Record<string, Reply>;
let stored: { spouse: SpouseFields | null; repairedHome: HomeAddressFields | null };
let answers: Record<string, string>;

function respond(r: Reply): Response {
  return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
    status: r.status,
    headers: { 'content-type': 'application/json' },
  });
}

/** What the server shows: the spouse's number masked (whole when revealed). */
function detailsBody(reveal: boolean) {
  const spouse = stored.spouse
    ? {
        ...stored.spouse,
        personalId:
          reveal || !stored.spouse.personalId
            ? stored.spouse.personalId
            : mask(stored.spouse.personalId),
      }
    : null;
  return {
    case: CASE,
    stored: {
      details: {},
      children: [],
      taxResidence: null,
      spouse,
      repairedHome: stored.repairedHome,
    },
  };
}

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  stored = { spouse: null, repairedHome: null };
  answers = { S3: 'no', L7: 'yes', L7A: 'yes', L7B: 'no', L9: 'yes' };
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'POST /api/v1/cases': { status: 200, body: CASE },
    'GET /api/v1/cases/c1/missing': { status: 200, body: { case: CASE, missing: [] } },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: u.pathname + u.search, body });
    const key = `${method} ${u.pathname}`;
    if (key === 'GET /api/v1/cases/c1/details') {
      return respond({ status: 200, body: detailsBody(u.search.includes('reveal=egn')) });
    }
    if (key === 'GET /api/v1/cases/c1/interview') {
      return respond({ status: 200, body: { case: CASE, step: {}, currentValue: null, answers } });
    }
    return respond(replies[key] ?? { status: 404, body: { code: 'not_found' } });
  });
});

const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } });
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const value = (id: string) => (screen.getByTestId(id) as HTMLInputElement).value;
const puts = () => calls.filter((c) => c.method === 'PUT');
const lastPut = () =>
  puts().at(-1)!.body as { spouse: SpouseFields | null; repairedHome: HomeAddressFields | null };
const open = async () => {
  renderDom(<DetailsScreen />);
  await waitFor(() => expect(screen.getByTestId('details-title')).toBeTruthy());
};
const errorsUnder = (id: string) =>
  screen.getByTestId(id).closest('div')!.parentElement!.textContent;

function fillSpouse(over: Partial<Record<string, string>> = {}) {
  const v = { firstName: 'Мария', lastName: 'Тестова', personalId: EGN, ...over };
  type('spouse-firstName', v.firstName);
  type('spouse-lastName', v.lastName);
  type('spouse-personalId', v.personalId);
  click('spouse-loanSignedBy-both');
}

function fillHome(over: Partial<Record<string, string>> = {}) {
  const v = {
    region: 'София',
    municipality: 'Столична',
    settlement: 'София',
    postcode: '1000',
    street: 'ул. Тестова 1, ет. 2, ап. 3',
    ...over,
  };
  for (const [k, text] of Object.entries(v)) type(`home-${k}`, text);
}

describe('spouse and repaired home on Your details', () => {
  it('shows both sections when L7, L7A and L9 are yes, whatever L7B says', async () => {
    answers = { ...answers, L7B: 'yes' };
    await open();
    expect(screen.getByTestId('spouse-section')).toBeTruthy();
    expect(screen.getByTestId('home-section')).toBeTruthy();
    expect(
      screen.getByRole('radiogroup', { name: messages.bg['spouse.loanSignedBy'] }),
    ).toBeTruthy();
  });

  it('shows only what applies, and nothing when no relief is in play and nothing is stored', async () => {
    answers = { L7: 'yes', L7A: 'no', L9: 'yes' };
    await open();
    expect(screen.queryByTestId('spouse-section')).toBeNull();
    expect(screen.getByTestId('home-section')).toBeTruthy();
  });

  it('hides both and sends null for them when no relief is in play', async () => {
    answers = { L7: 'no', L9: 'no' };
    await open();
    expect(screen.queryByTestId('spouse-section')).toBeNull();
    expect(screen.queryByTestId('home-section')).toBeNull();
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(lastPut()).toMatchObject({ spouse: null, repairedHome: null });
  });

  it('saves the spouse and the address as typed', async () => {
    await open();
    fillSpouse();
    fillHome();
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(lastPut().spouse).toEqual({
      firstName: 'Мария',
      middleName: null,
      lastName: 'Тестова',
      personalId: EGN,
      loanSignedBy: 'both',
    });
    expect(lastPut().repairedHome).toEqual({
      region: 'София',
      municipality: 'Столична',
      settlement: 'София',
      postcode: '1000',
      street: 'ул. Тестова 1, ет. 2, ап. 3',
    });
  });

  it('accepts an ЛНЧ for the spouse', async () => {
    await open();
    fillSpouse({ personalId: LNCH });
    fillHome();
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(lastPut().spouse?.personalId).toBe(LNCH);
  });
});

describe('spouse and repaired home on Your details: errors and masked numbers', () => {
  it('refuses empty and wrong entries on the screen, field by field, without calling the server', async () => {
    await open();
    type('spouse-personalId', '1234567890');
    type('home-postcode', '12A4');
    click('details-save');
    await waitFor(() => expect(screen.getByTestId('details-banner')).toBeTruthy());
    expect(puts()).toHaveLength(0);
    expect(errorsUnder('spouse-firstName')).toContain(messages.bg['error.required']);
    expect(errorsUnder('spouse-personalId')).toContain(messages.bg['error.invalid_egn']);
    expect(screen.getByText(messages.bg['error.invalid_choice'])).toBeTruthy();
    expect(errorsUnder('home-postcode')).toContain(messages.bg['error.invalid_postcode']);
    expect(errorsUnder('home-street')).toContain(messages.bg['error.required']);
    // editing a field takes its error away
    type('spouse-firstName', 'Мария');
    expect(errorsUnder('spouse-firstName')).not.toContain(messages.bg['error.required']);
  });

  it('shows each server error on the field of its path', async () => {
    await open();
    fillSpouse();
    fillHome();
    replies['PUT /api/v1/cases/c1/details'] = {
      status: 422,
      body: {
        code: 'validation_failed',
        errors: [
          { field: 'spouse.lastName', code: 'invalid_name' },
          { field: 'repairedHome.postcode', code: 'invalid_postcode' },
          { field: 'repairedHome.street', code: 'invalid_address' },
        ],
      },
    };
    click('details-save');
    await waitFor(() => expect(screen.getByTestId('details-banner')).toBeTruthy());
    expect(errorsUnder('spouse-lastName')).toContain(messages.bg['error.invalid_name']);
    expect(errorsUnder('spouse-firstName')).not.toContain(messages.bg['error.invalid_name']);
    expect(errorsUnder('home-postcode')).toContain(messages.bg['error.invalid_postcode']);
    expect(errorsUnder('home-street')).toContain(messages.bg['error.invalid_address']);
  });

  it('keeps the masked number as it is when nothing changed, with no reveal', async () => {
    stored = {
      spouse: { firstName: 'Мария', lastName: 'Тестова', personalId: EGN, loanSignedBy: 'self' },
      repairedHome: {
        region: 'София',
        municipality: 'Столична',
        settlement: 'София',
        postcode: '1000',
        street: 'ул. Тестова 1',
      },
    };
    await open();
    expect(value('spouse-personalId')).toBe(mask(EGN));
    expect(screen.getByText(messages.bg['spouse.pid.masked'])).toBeTruthy();
    expect(value('home-street')).toBe('ул. Тестова 1');
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(lastPut().spouse?.personalId).toBe(mask(EGN));
    expect(lastPut().spouse?.loanSignedBy).toBe('self');
    expect(calls.some((c) => c.path.includes('reveal=egn'))).toBe(false);
  });

  it('refuses a mask that is not the stored one', async () => {
    stored = {
      spouse: { firstName: 'Мария', lastName: 'Тестова', personalId: EGN, loanSignedBy: 'self' },
      repairedHome: null,
    };
    await open();
    type('spouse-personalId', '******9999');
    click('details-save');
    await waitFor(() => expect(screen.getByTestId('details-banner')).toBeTruthy());
    expect(errorsUnder('spouse-personalId')).toContain(messages.bg['error.invalid_egn']);
    expect(puts()).toHaveLength(0);
  });

  it('shows stored data although no relief applies any more, and removing it sends null', async () => {
    answers = { L7: 'no', L9: 'no' };
    stored = {
      spouse: { firstName: 'Мария', lastName: 'Тестова', personalId: EGN, loanSignedBy: 'both' },
      repairedHome: { settlement: 'София', street: 'ул. Тестова 1', postcode: '1000' },
    };
    await open();
    expect(screen.getByTestId('spouse-section')).toBeTruthy();
    expect(screen.getByTestId('home-section')).toBeTruthy();
    click('spouse-clear');
    click('home-clear');
    expect(value('spouse-firstName')).toBe('');
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(lastPut()).toMatchObject({ spouse: null, repairedHome: null });
  });
});

describe('spouse and repaired home on Your details: accessibility and texts', () => {
  it('is labelled for screen readers and never puts a value in the console', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    await open();
    expect(
      screen.getByRole('radiogroup', { name: messages.bg['spouse.loanSignedBy'] }),
    ).toBeTruthy();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(
      expect.arrayContaining([messages.bg['spouse.title'], messages.bg['repairedHome.title']]),
    );
    fillSpouse();
    fillHome();
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    for (const spy of spies) {
      for (const args of spy.mock.calls) {
        const text = JSON.stringify(args);
        expect(text).not.toContain(EGN);
        expect(text).not.toContain('Тестова 1');
      }
    }
    spies.forEach((s) => s.mockRestore());
  });

  it('has every text in English as well', () => {
    const keys = Object.keys(messages.bg).filter(
      (k) =>
        k.startsWith('spouse.') || k.startsWith('repairedHome.') || k === 'error.invalid_postcode',
    );
    expect(keys.length).toBeGreaterThan(15);
    for (const key of keys) expect(messages.en).toHaveProperty([key]);
  });
});

const spouse = (over: Partial<SpouseForm> = {}): SpouseForm => ({
  ...emptySpouse(),
  firstName: 'Мария',
  lastName: 'Тестова',
  personalId: EGN,
  loanSignedBy: 'self',
  ...over,
});
const home = (over: Partial<HomeForm> = {}): HomeForm => ({
  region: 'София',
  municipality: 'Столична',
  settlement: 'София',
  postcode: '1000',
  street: 'ул. Тестова 1',
  ...over,
});
const needed = reliefContext({ L7: 'yes', L7A: 'yes', L9: 'yes' });
const none = reliefContext({ L7: 'no', L9: 'no' });

describe('relief parties model', () => {
  it('works out what the questionnaire needs', () => {
    expect(needed).toEqual({ spouseNeeded: true, homeNeeded: true });
    expect(reliefContext({ L7: 'yes', L7A: 'no' }).spouseNeeded).toBe(false);
    expect(reliefContext({ L7: 'yes', L7A: 'yes', L7B: 'yes' }).spouseNeeded).toBe(true);
    expect(reliefContext(null)).toEqual({ spouseNeeded: false, homeNeeded: false });
    expect(showSpouse(none, { firstName: 'А' })).toBe(true);
    expect(showSpouse(none, null)).toBe(false);
    expect(showHome(none, { street: 'х' })).toBe(true);
    expect(showHome(needed, null)).toBe(true);
  });

  it('accepts a full spouse and home, and names every wrong field by its path', () => {
    expect(validateSpouse(spouse(), needed, null)).toEqual({});
    expect(validateHome(home(), needed)).toEqual({});
    expect(validateSpouse(emptySpouse(), needed, null)).toEqual({
      'spouse.firstName': 'required',
      'spouse.lastName': 'required',
      'spouse.personalId': 'required',
      'spouse.loanSignedBy': 'invalid_choice',
    });
    expect(validateSpouse(spouse({ firstName: '1x', personalId: '123' }), needed, null)).toEqual({
      'spouse.firstName': 'invalid_name',
      'spouse.personalId': 'invalid_egn',
    });
    expect(validateHome(emptyHome(), needed)).toEqual({
      'repairedHome.region': 'required',
      'repairedHome.municipality': 'required',
      'repairedHome.settlement': 'required',
      'repairedHome.street': 'required',
      'repairedHome.postcode': 'required',
    });
    expect(validateHome(home({ postcode: '100' }), needed)).toEqual({
      'repairedHome.postcode': 'invalid_postcode',
    });
  });

  it('asks for nothing when empty and not needed, but checks what was entered', () => {
    expect(validateSpouse(emptySpouse(), none, null)).toEqual({});
    expect(validateHome(emptyHome(), none)).toEqual({});
    expect(validateSpouse(spouse({ loanSignedBy: '' }), none, null)).toEqual({});
    expect(validateHome(home({ postcode: 'abcd' }), none)).toEqual({
      'repairedHome.postcode': 'invalid_postcode',
    });
  });

  it('keeps a mask only when it is the one stored', () => {
    const m = mask(EGN);
    expect(validateSpouse(spouse({ personalId: m }), needed, m)).toEqual({});
    expect(validateSpouse(spouse({ personalId: m }), needed, null)).toEqual({
      'spouse.personalId': 'invalid_egn',
    });
  });

  it('turns blank forms into null and trims the rest', () => {
    expect(spouseBody(emptySpouse())).toBeNull();
    expect(homeBody(emptyHome())).toBeNull();
    expect(
      spouseBody(spouse({ firstName: ' Мария ', middleName: '', personalId: ` ${EGN} ` })),
    ).toEqual({
      firstName: 'Мария',
      middleName: null,
      lastName: 'Тестова',
      personalId: EGN,
      loanSignedBy: 'self',
    });
    expect(homeBody(home({ street: ' ул. Х ' }))?.street).toBe('ул. Х');
  });

  it('keeps only the server errors of these two objects', () => {
    expect(
      serverReliefErrors([
        { field: 'spouse.personalId', code: 'invalid_egn' },
        { field: 'repairedHome.postcode', code: 'invalid_postcode' },
        { field: 'children[0].firstName', code: 'required' },
        { field: 'iban', code: 'invalid_iban' },
      ]),
    ).toEqual({ 'spouse.personalId': 'invalid_egn', 'repairedHome.postcode': 'invalid_postcode' });
    expect(serverReliefErrors(undefined)).toEqual({});
  });
});
