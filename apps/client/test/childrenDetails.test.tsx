// @vitest-environment jsdom
import { Synthetic } from '@taxfiller/test-data';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DetailsScreen } from '../src/features/finish/components/Screens';
import {
  type ChildForm,
  childrenContext,
  emptyChild,
  needsWholeNumbers,
  normaliseDate,
  serverChildErrors,
  validateChildren,
  withCounts,
  withWholeNumbers,
} from '../src/features/finish/model/children';
import { lnchCheckDigit } from '../src/interview/identifiers';
import type { ChildFields } from '../src/api/finishTypes';
import { messages } from '../src/i18n/messages';
import { CASE } from './finishFixtures';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

const synthetic = new Synthetic(11);
const EGN_A = synthetic.egn(new Date(Date.UTC(2018, 4, 17)), true);
const EGN_B = synthetic.egn(new Date(Date.UTC(2020, 8, 3)), false);
const LNCH_BODY = '123456789';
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
let stored: { taxResidence: string | null; children: ChildFields[] };
let answers: Record<string, string>;

function respond(r: Reply): Response {
  return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
    status: r.status,
    headers: { 'content-type': 'application/json' },
  });
}

/** What the server shows: the stored children with their numbers masked (whole when revealed). */
function detailsBody(reveal: boolean) {
  const children = stored.children.map((c) => ({
    ...c,
    personalId: reveal || !c.personalId ? c.personalId : mask(c.personalId),
  }));
  return { case: CASE, stored: { details: {}, taxResidence: stored.taxResidence, children } };
}

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  stored = { taxResidence: null, children: [] };
  answers = { S3: 'yes', L2: 'no' };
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
const puts = () => calls.filter((c) => c.method === 'PUT');
const lastPut = () =>
  puts().at(-1)!.body as { children: ChildFields[]; details: Record<string, string> };
const open = async () => {
  renderDom(<DetailsScreen />);
  await waitFor(() => expect(screen.getByTestId('details-title')).toBeTruthy());
};

const idOf = (index: number, field: string) => `child-${index}-${field}`;

/** Fills the required fields of the child at `index` (its card must be open). */
function fillChild(index: number, over: Partial<Record<string, string>> = {}) {
  const v: Record<string, string | undefined> = {
    firstName: 'Мила',
    lastName: 'Тестова',
    personalId: EGN_A,
    ...over,
  };
  type(idOf(index, 'firstName'), v.firstName!);
  type(idOf(index, 'lastName'), v.lastName!);
  type(idOf(index, 'personalId'), v.personalId!);
  if (v.birthDate) type(idOf(index, 'birthDate'), v.birthDate);
  click(idOf(index, 'residence-BG'));
  click(idOf(index, 'role-parent'));
  click(idOf(index, 'notInStateCare'));
}

describe('children on Your details', () => {
  it('shows the section when the questionnaire expects children, and tax residence always', async () => {
    await open();
    expect(screen.getByTestId('children-section')).toBeTruthy();
    expect(screen.getByTestId('children-none')).toBeTruthy();
    expect(screen.getByTestId('details-residence-BG')).toBeTruthy();
    expect(screen.getByTestId('details-residence-EU_EEA')).toBeTruthy();
  });

  it('hides the section when no children are expected and none are stored', async () => {
    answers = { S3: 'no' };
    await open();
    expect(screen.queryByTestId('children-section')).toBeNull();
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(lastPut().children).toEqual([]);
  });

  it('adds two children and saves them with the residence, ISO dates and matching counts', async () => {
    answers = { S3: 'yes', L2: 'yes' };
    await open();
    click('details-residence-BG');
    click('children-add');
    fillChild(0);
    click('children-add');
    fillChild(1, { personalId: LNCH, birthDate: '03.09.2020', firstName: 'Иво' });
    click('child-1-disabled');
    type('child-1-decisionNumber', '1234');
    type('child-1-decisionDate', '2026-01-15');
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    const put = puts()[0]!.body as { taxResidence: string };
    expect(put.taxResidence).toBe('BG');
    const { children, details } = lastPut();
    expect(children).toHaveLength(2);
    expect(children[0]).toMatchObject({
      firstName: 'Мила',
      personalId: EGN_A,
      residence: 'BG',
      role: 'parent',
      notInStateCare: true,
      disabled: false,
      disabilityDecision: null,
      otherParent: null,
    });
    expect(children[1]).toMatchObject({
      firstName: 'Иво',
      personalId: LNCH,
      birthDate: '2020-09-03',
      disabled: true,
      disabilityDecision: { number: '1234', date: '2026-01-15', validUntil: null },
    });
    expect(details).toMatchObject({ 'children.count': '2', 'children.disabled_count': '1' });
  });

  it('removes one child after asking, and the other keeps its place', async () => {
    answers = { S3: 'yes', L2: 'yes' };
    await open();
    click('children-add');
    fillChild(0, { firstName: 'Първо' });
    click('children-add');
    fillChild(1, { firstName: 'Второ', personalId: EGN_B });
    click('child-1-disabled');
    click('child-0-remove');
    expect(screen.getByTestId('child-0-remove-ask').textContent).toContain('Дете 1: Първо Тестова');
    click('child-0-remove-no');
    expect(screen.queryByTestId('child-0-remove-ask')).toBeNull();
    click('child-0-remove');
    click('child-0-remove-yes');
    expect(screen.queryByTestId('child-1')).toBeNull();
    expect((screen.getByTestId('child-0-firstName') as HTMLInputElement).value).toBe('Второ');
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(lastPut().children.map((c) => c.firstName)).toEqual(['Второ']);
    expect(lastPut().details['children.count']).toBe('1');
  });

  it('names the removal and the edit after the child for screen readers', async () => {
    await open();
    click('children-add');
    type('child-0-firstName', 'Мила');
    expect(screen.getByTestId('child-0-remove').getAttribute('aria-label')).toBe(
      'Премахни Дете 1: Мила',
    );
    expect(screen.getByTestId('child-0-toggle').getAttribute('aria-label')).toBe(
      'Готово, свий Дете 1: Мила',
    );
    expect(screen.getByRole('radiogroup', { name: 'Къде живее детето?' })).toBeTruthy();
  });

  it('keeps the visible text of the toggle inside its name, open and closed, in both languages', async () => {
    await open();
    click('children-add');
    const toggle = screen.getByTestId('child-0-toggle');
    expect(toggle.textContent).toBe(messages.bg['children.done']);
    expect(toggle.getAttribute('aria-label')).toContain(messages.bg['children.done']);
    click('child-0-toggle');
    const closed = screen.getByTestId('child-0-toggle');
    expect(closed.textContent).toBe(messages.bg['children.edit']);
    expect(closed.getAttribute('aria-label')).toContain(messages.bg['children.edit']);
    expect(messages.en['children.doneLabel']).toContain(messages.en['children.done']);
    expect(messages.en['children.editLabel']).toContain(messages.en['children.edit']);
  });
});

describe('children on Your details: errors and masked numbers', () => {
  it('refuses an empty child on the screen without calling the server, field by field', async () => {
    await open();
    click('children-add');
    type('child-0-personalId', '1234567890');
    click('details-save');
    await waitFor(() => expect(screen.getByTestId('details-banner')).toBeTruthy());
    expect(puts()).toHaveLength(0);
    const errors = screen.getAllByTestId('field-error').map((e) => e.textContent);
    expect(errors).toContain(messages.bg['error.invalid_egn']);
    expect(errors).toContain(messages.bg['error.required']);
    expect(screen.getByText(messages.bg['error.invalid_role'])).toBeTruthy();
    expect(screen.getByText(messages.bg['error.invalid_residence'])).toBeTruthy();
  });

  it('shows each server error on the field of its path and opens that child', async () => {
    await open();
    click('children-add');
    fillChild(0);
    click('children-add');
    fillChild(1, { firstName: 'Иво' });
    click('child-0-toggle');
    replies['PUT /api/v1/cases/c1/details'] = {
      status: 422,
      body: {
        code: 'validation_failed',
        errors: [
          { field: 'children[1].birthDate', code: 'invalid_date' },
          { field: 'children[1].lastName', code: 'invalid_name' },
          { field: 'taxResidence', code: 'invalid_residence' },
        ],
      },
    };
    click('details-save');
    await waitFor(() => expect(screen.getByTestId('details-banner')).toBeTruthy());
    expect(screen.queryByTestId('child-0-firstName')).toBeNull();
    const birth = screen.getByTestId('child-1-birthDate').closest('div')!.parentElement!;
    expect(birth.textContent).toContain(messages.bg['error.invalid_date']);
    const last = screen.getByTestId('child-1-lastName').closest('div')!.parentElement!;
    expect(last.textContent).toContain(messages.bg['error.invalid_name']);
    const first = screen.getByTestId('child-1-firstName').closest('div')!.parentElement!;
    expect(first.textContent).not.toContain(messages.bg['error.invalid_name']);
    expect(screen.getByText(messages.bg['error.invalid_residence'])).toBeTruthy();
    // editing the field takes its error away
    type('child-1-birthDate', '2020-09-03');
    expect(birth.textContent).not.toContain(messages.bg['error.invalid_date']);
  });

  it('keeps masked numbers as they are when nothing changed, with no reveal', async () => {
    stored = {
      taxResidence: 'BG',
      children: [
        {
          firstName: 'А',
          lastName: 'Б',
          personalId: EGN_A,
          residence: 'BG',
          role: 'parent',
          notInStateCare: true,
          disabled: false,
        },
        {
          firstName: 'В',
          lastName: 'Г',
          personalId: EGN_B,
          residence: 'BG',
          role: 'guardian',
          notInStateCare: true,
          disabled: false,
        },
      ],
    };
    await open();
    click('child-1-toggle');
    expect((screen.getByTestId('child-1-personalId') as HTMLInputElement).value).toBe(mask(EGN_B));
    expect(screen.getByText(messages.bg['children.pid.masked'])).toBeTruthy();
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(lastPut().children.map((c) => c.personalId)).toEqual([mask(EGN_A), mask(EGN_B)]);
    expect(calls.some((c) => c.path.includes('reveal=egn'))).toBe(false);
  });

  it('fetches the whole numbers once when a child moved up after a removal', async () => {
    stored = {
      taxResidence: 'BG',
      children: [
        {
          firstName: 'А',
          lastName: 'Б',
          personalId: EGN_A,
          residence: 'BG',
          role: 'parent',
          notInStateCare: true,
          disabled: false,
        },
        {
          firstName: 'В',
          lastName: 'Г',
          personalId: EGN_B,
          residence: 'BG',
          role: 'parent',
          notInStateCare: true,
          disabled: false,
        },
      ],
    };
    await open();
    click('child-0-remove');
    click('child-0-remove-yes');
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(calls.filter((c) => c.path.includes('reveal=egn'))).toHaveLength(1);
    expect(lastPut().children.map((c) => c.personalId)).toEqual([EGN_B]);
  });
});

describe('children on Your details: the questionnaire and the whole numbers', () => {
  it('says so and sends nothing when the whole numbers cannot be read (a delegate)', async () => {
    stored = {
      taxResidence: 'BG',
      children: [
        {
          firstName: 'А',
          lastName: 'Б',
          personalId: EGN_A,
          residence: 'BG',
          role: 'parent',
          notInStateCare: true,
          disabled: false,
        },
        {
          firstName: 'В',
          lastName: 'Г',
          personalId: EGN_B,
          residence: 'BG',
          role: 'parent',
          notInStateCare: true,
          disabled: false,
        },
      ],
    };
    await open();
    click('child-0-remove');
    click('child-0-remove-yes');
    const original = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      url.includes('reveal=egn')
        ? respond({ status: 403, body: { code: 'owner_in_person_required' } })
        : original(url, init),
    );
    click('details-save');
    await waitFor(() =>
      expect(screen.getByTestId('details-banner').textContent).toBe(
        messages.bg['children.revealFailed'],
      ),
    );
    expect(puts()).toHaveLength(0);
  });

  it('holds the questionnaire answers: children expected, a disability yes or no', async () => {
    await open();
    click('details-save');
    await waitFor(() => expect(screen.getByTestId('children-error')).toBeTruthy());
    expect(screen.getByTestId('children-error').textContent).toBe(
      messages.bg['error.children_required'],
    );
    expect(puts()).toHaveLength(0);

    click('children-add');
    fillChild(0);
    click('child-0-disabled');
    click('details-save');
    await waitFor(() =>
      expect(screen.getByText(messages.bg['error.disabled_not_expected'])).toBeTruthy(),
    );
    expect(puts()).toHaveLength(0);
  });

  it('asks for a disabled child when the answer says one has a disability', async () => {
    answers = { S3: 'yes', L2: 'yes' };
    await open();
    click('children-add');
    fillChild(0);
    click('details-save');
    await waitFor(() =>
      expect(screen.getByTestId('children-error').textContent).toBe(
        messages.bg['error.disabled_child_required'],
      ),
    );
  });

  it('writes the screen in English too and never puts a value in the console', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    await open();
    click('children-add');
    fillChild(0);
    click('details-save');
    await waitFor(() => expect(puts()).toHaveLength(1));
    for (const spy of spies) {
      for (const args of spy.mock.calls) expect(JSON.stringify(args)).not.toContain(EGN_A);
    }
    spies.forEach((s) => s.mockRestore());
    for (const key of Object.keys(messages.bg).filter((k) => k.startsWith('children.'))) {
      expect(messages.en).toHaveProperty([key]);
    }
  });
});

const child = (over: Partial<ChildForm> = {}): ChildForm => ({
  ...emptyChild('k'),
  firstName: 'Мила',
  lastName: 'Тестова',
  personalId: EGN_A,
  residence: 'BG',
  role: 'parent',
  notInStateCare: true,
  ...over,
});
const ctx = childrenContext({ S3: 'yes', L2: 'no' });

describe('children model', () => {
  it('reads dates as ISO or DD.MM.YYYY and refuses impossible ones', () => {
    expect(normaliseDate('2020-09-03')).toBe('2020-09-03');
    expect(normaliseDate('3.9.2020')).toBe('2020-09-03');
    expect(normaliseDate('31.02.2020')).toBeNull();
    expect(normaliseDate('2020/09/03')).toBeNull();
  });

  it('accepts a complete child with an ЕГН and needs the birth date for a ЛНЧ', () => {
    expect(validateChildren([child()], ctx, [])).toEqual({});
    const lnch = validateChildren([child({ personalId: LNCH })], ctx, []);
    expect(lnch).toEqual({ 'children[0].birthDate': 'required' });
    expect(
      validateChildren([child({ personalId: LNCH, birthDate: '2019-02-03' })], ctx, []),
    ).toEqual({});
  });

  it('names every wrong field by its path', () => {
    const errors = validateChildren(
      [
        child({
          firstName: '',
          lastName: '1',
          personalId: '123',
          residence: '',
          role: 'x',
          notInStateCare: false,
        }),
      ],
      ctx,
      [],
    );
    expect(errors).toEqual({
      'children[0].firstName': 'required',
      'children[0].birthDate': 'required',
      'children[0].lastName': 'invalid_name',
      'children[0].personalId': 'invalid_egn',
      'children[0].residence': 'invalid_residence',
      'children[0].role': 'invalid_role',
      'children[0].notInStateCare': 'required',
    });
  });

  it('checks the other parent only when it is added, and the decision dates when disabled', () => {
    const other = child({ hasOtherParent: true, otherFirstName: 'Ан', otherPersonalId: '12' });
    expect(validateChildren([other], ctx, [])).toEqual({
      'children[0].otherParent.lastName': 'required',
      'children[0].otherParent.personalId': 'invalid_egn',
    });
    const dis = child({ disabled: true, decisionDate: 'вчера' });
    expect(validateChildren([dis], childrenContext({ S3: 'yes' }), [])).toEqual({
      'children[0].disabilityDecision.date': 'invalid_date',
    });
  });

  it('keeps a mask only when it is the one stored for that child', () => {
    const stored: ChildFields[] = [{ personalId: mask(EGN_A) }];
    const kept = child({ origin: 0, personalId: mask(EGN_A) });
    expect(validateChildren([kept], ctx, stored)).toEqual({});
    const other = child({ origin: 0, personalId: mask(EGN_B) });
    expect(validateChildren([other], ctx, stored)['children[0].personalId']).toBe('invalid_egn');
  });

  it('works out the counts, the moved children and their whole numbers', () => {
    const forms = [child({ origin: 1, personalId: mask(EGN_B) })];
    expect(needsWholeNumbers(forms)).toBe(true);
    expect(needsWholeNumbers([child({ origin: 0, personalId: mask(EGN_A) })])).toBe(false);
    const whole = withWholeNumbers([{ personalId: mask(EGN_B) }], forms, [
      { personalId: EGN_A },
      { personalId: EGN_B },
    ]);
    expect(whole[0]!.personalId).toBe(EGN_B);
    expect(withCounts({ 'children.count': '5' }, [child(), child({ disabled: true })])).toEqual({
      'children.count': '2',
      'children.disabled_count': '1',
    });
    expect(withCounts({ 'children.count': '5' }, [])).toEqual({ 'children.count': '5' });
  });

  it('maps server errors to paths and a count mismatch to the section', () => {
    expect(
      serverChildErrors([
        { field: 'children[1].birthDate', code: 'required' },
        { field: 'details.children.count', code: 'children_count_mismatch' },
        { field: 'egn', code: 'invalid_egn' },
      ]),
    ).toEqual({ 'children[1].birthDate': 'required', children: 'children_count_mismatch' });
  });
});
