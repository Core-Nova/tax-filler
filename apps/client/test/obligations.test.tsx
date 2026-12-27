// @vitest-environment jsdom
import type { PersonObligations } from '@taxfiller/api-types';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameInset } from '../src/components/contentWidth';
import { TaxpayerFrameView } from '../src/features/taxpayerFrame';
import { ObligationsSection } from '../src/features/obligations';
import { ObligationsScreen } from '../src/features/obligations/components/ObligationsScreen';
import { chosenCase, unchooseCase } from '../src/features/questionnaire';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { SignedInHome } from '../src/features/home/components/SignedInHome';
import { useAuth, useI18n } from '../src/providers';
import { size } from '../src/theme/tokens';
import { renderDom } from './dom';
import { QUESTIONS_BODY, RESULT } from './obligationFixtures';
import { hierarchyProblems } from './support/buttonHierarchy';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), navigate: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  usePathname: () => '/obligations',
}));

type Reply = { status: number; body: unknown } | 'throw';
interface Call {
  route: string;
  body: unknown;
}

const PACK = '/api/v1/jurisdictions/BG/2026';
const NOW = () => new Date('2027-01-09T23:30:00Z'); // already 10 January in Sofia

let calls: Call[];
let replies: Record<string, Reply>;

function resultOf(over: Partial<PersonObligations>): Reply {
  return { status: 200, body: { ...RESULT, ...over } };
}

beforeEach(() => {
  calls = [];
  for (const spy of Object.values(router)) spy.mockClear();
  unchooseCase();
  setFlagOverride('portal.obligations', true);
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/jurisdictions': {
      status: 200,
      body: { jurisdictions: [], default: { country: 'BG', taxYear: 2026 } },
    },
    [`GET ${PACK}/obligation-questions`]: { status: 200, body: QUESTIONS_BODY },
    [`POST ${PACK}/obligations`]: { status: 200, body: RESULT },
    'POST /api/v1/cases': {
      status: 201,
      body: { id: 'case-1', taxYear: 2026, currency: 'EUR', status: 'draft', version: 1 },
    },
    'POST /api/v1/auth/logout': { status: 200, body: {} },
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const route = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({ route, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
    const reply = replies[route] ?? { status: 404, body: { code: 'not_found' } };
    if (reply === 'throw') return Promise.reject(new TypeError('fetch failed'));
    return Promise.resolve(
      new Response(JSON.stringify(reply.body), {
        status: reply.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
});

afterEach(() => {
  setFlagOverride('portal.obligations', undefined);
  vi.unstubAllGlobals();
});

const press = (id: string) => fireEvent.click(screen.getByTestId(id));
const pressSoon = async (id: string) => fireEvent.click(await screen.findByTestId(id));
const questionIs = (text: string) =>
  waitFor(() => {
    expect(screen.getByTestId('obligation-question').textContent).toBe(text);
  });
/** The answers reach the page through the query cache, a tick after the press. */
const goOn = async () => {
  await waitFor(() => {
    expect(screen.getByTestId('obligation-continue').getAttribute('aria-disabled')).not.toBe(
      'true',
    );
  });
  press('obligation-continue');
};
const typeDate = (day: string, month: string, year: string) => {
  fireEvent.change(screen.getByTestId('field-day'), { target: { value: day } });
  fireEvent.change(screen.getByTestId('field-month'), { target: { value: month } });
  fireEvent.change(screen.getByTestId('field-year'), { target: { value: year } });
};
const asked = () => calls.filter((c) => c.route === `POST ${PACK}/obligations`);

const phone = () => renderDom(<ObligationsScreen now={NOW} />);
/** Inside the desktop frame: the questions stand in groups. */
const desktop = () =>
  renderDom(
    <FrameInset inset={size.sidebar}>
      <ObligationsScreen now={NOW} />
    </FrameInset>,
  );

/** Straight to the result: one answer, then "See the result". */
async function toResult() {
  phone();
  await pressSoon('answer-resident-yes');
  await questionIs('Как работи?');
  press('obligation-see-result');
  await screen.findByTestId('obligation-next');
}

describe('the profile on the phone: one question at a time', () => {
  it('asks in order, opens follow-ups, goes back with the answers kept, and ends in the result', async () => {
    phone();
    await questionIs('Живя ли в България?');
    expect(screen.queryByTestId('answer-work-employed')).toBeNull();
    press('answer-resident-yes');
    await questionIs('Как работи?');
    expect(screen.getByTestId('obligation-help').textContent).toBe('Избери всичко, което важи.');
    press('answer-work-freelance');
    await goOn();
    await questionIs('От коя дата работиш за себе си?');
    press('obligation-back');
    await questionIs('Как работи?');
    expect(screen.getByTestId('answer-work-freelance').getAttribute('aria-checked')).toBe('true');
    await goOn();
    await questionIs('От коя дата работиш за себе си?');
    typeDate('1', '3', '2026');
    await goOn();
    await questionIs('Ако си спрял, кога?');
    await goOn(); // optional: it may stay empty
    await questionIs('Имаш ли невърнат заем?');
    expect(screen.getByTestId('amount-loans_year').textContent).toBe(
      'Остатък за годината: 1\u00a0234,50\u00a0€',
    );
    expect(screen.getByTestId('obligation-question-amounts-check')).toBeTruthy();
    press('answer-loans-no');
    await screen.findByTestId('obligation-next');
    expect(asked()).toEqual([
      {
        route: `POST ${PACK}/obligations`,
        body: {
          asOf: '2027-01-10',
          answers: {
            resident: 'yes',
            work: ['freelance'],
            activity_from: '2026-03-01',
            loans: 'no',
          },
        },
      },
    ]);
  });

  it('tells "none of these" from no answer, and leaves a skipped question out of what is sent', async () => {
    phone();
    await questionIs('Живя ли в България?');
    press('obligation-later');
    await questionIs('Как работи?');
    expect(screen.getByTestId('obligation-continue').getAttribute('aria-disabled')).toBe('true');
    press('answer-work-none-of-these');
    await goOn();
    await questionIs('Имаш ли невърнат заем?');
    press('obligation-later');
    await screen.findByTestId('obligation-next');
    expect(asked()[0]?.body).toEqual({ asOf: '2027-01-10', answers: { work: [] } });
    expect(screen.getByTestId('obligation-incomplete').textContent).toContain('2');
  });

  it('says when a date is wrong and does not take it', async () => {
    phone();
    await pressSoon('obligation-later');
    await questionIs('Как работи?');
    press('answer-work-freelance');
    await goOn();
    await questionIs('От коя дата работиш за себе си?');
    typeDate('31', '2', '2026');
    fireEvent.blur(screen.getByTestId('field-year'));
    expect(screen.getByTestId('answer-activity_from-error').getAttribute('role')).toBe('alert');
    expect(screen.getByTestId('obligation-continue').getAttribute('aria-disabled')).toBe('true');
  });

  it('leaves to Home from the first question', async () => {
    phone();
    await questionIs('Живя ли в България?');
    press('obligation-back');
    expect(router.replace).toHaveBeenCalledWith('/');
  });
});

describe('the profile on a wide page: grouped', () => {
  it('shows every question asked, follow-ups in the same card, and takes an answer back', async () => {
    desktop();
    const work = await screen.findByTestId('obligation-group-work');
    expect(screen.getByTestId('obligation-group-resident')).toBeTruthy();
    expect(within(work).queryByTestId('obligation-question-activity_from')).toBeNull();
    press('answer-work-freelance');
    await within(work).findByTestId('obligation-question-activity_from');
    typeDateIn('activity_from');
    await pressSoon('obligation-clear-activity_from');
    await waitFor(() => {
      expect(fieldsOf('activity_from')).toEqual(['', '', '']);
    });
    press('obligation-clear-work');
    await waitFor(() => {
      expect(within(work).queryByTestId('obligation-question-activity_from')).toBeNull();
    });
    press('answer-loans-yes');
    press('obligation-see-result');
    await screen.findByTestId('obligation-next');
    expect(asked()[0]?.body).toEqual({ asOf: '2027-01-10', answers: { loans: 'yes' } });
  });
});

const fields = (key: string) =>
  within(screen.getByTestId(`answer-${key}-date`)).getAllByRole<HTMLInputElement>('textbox');
const fieldsOf = (key: string) => fields(key).map((f) => f.value);
function typeDateIn(key: string) {
  ['1', '3', '2026'].forEach((value, i) => {
    const field = fields(key)[i];
    if (field) fireEvent.change(field, { target: { value } });
  });
  expect(fieldsOf(key)).toEqual(['1', '3', '2026']);
}

const part = (name: string) => within(screen.getByTestId(`obligation-part-${name}`));

describe('the result', () => {
  it('opens with what comes next and when, and says the list is not complete', async () => {
    await toResult();
    const next = screen.getByTestId('obligation-next');
    expect(within(next).getByTestId('obligation-next-title').textContent).toBe(
      'Задължение registration',
    );
    expect(within(next).getByTestId('obligation-due').textContent).toBe('до 20.01.2027 (сряда)');
    expect(screen.getByTestId('obligation-incomplete')).toBeTruthy();
  });

  it('groups the dates by month with the moved day, reason, documents and fine', async () => {
    await toResult();
    const may = screen.getByTestId('month-2027-05');
    expect(within(may).getByTestId('obligation-due').textContent).toBe(
      'до 04.05.2027 (вторник), за 2026\u00a0г.',
    );
    expect(within(may).getByTestId('obligation-moved').textContent).toContain('01.05.2027');
    expect(within(may).getByTestId('why-annual_return').textContent).toContain('Причина');
    expect(within(may).getByTestId('prepare-annual_return').textContent).toContain(
      'Служебна бележка',
    );
    expect(within(may).getByTestId('penalty-annual_return').textContent).toContain(
      'от 100,00\u00a0€ до 500,00\u00a0€',
    );
    // the second date of the monthly one is a short line, not the whole card again
    const february = screen.getByTestId('month-2027-02');
    expect(within(february).getByTestId('later-advance')).toBeTruthy();
    expect(within(february).queryByTestId('why-advance')).toBeNull();
  });

  it('marks what is not checked, and only that', async () => {
    await toResult();
    expect(screen.getByTestId('check-advance').textContent).toBe('Провери със счетоводител');
    expect(screen.queryByTestId('check-annual_return')).toBeNull();
  });

  it('keeps choices, one-off things, passed and undated ones in their own parts', async () => {
    await toResult();
    expect(part('optional').getByTestId('obligation-discount')).toBeTruthy();
    expect(part('once').getByTestId('obligation-registration')).toBeTruthy();
    expect(part('passed').getByTestId('obligation-passed-dates').textContent).toContain(
      '01.06.2026',
    );
    expect(part('undated').getByTestId('obligation-waiting')).toBeTruthy();
    expect(
      within(screen.getByTestId('obligation-timeline')).queryByTestId('obligation-discount'),
    ).toBeNull();
    expect(screen.getByTestId('hint-tip')).toBeTruthy();
  });

  it('jumps from an undecided entry to its question and comes back with the new answer', async () => {
    await toResult();
    press('undecided-loans_part-loans');
    await questionIs('Имаш ли невърнат заем?');
    press('answer-loans-no');
    await screen.findByTestId('obligation-next');
    expect(asked().at(-1)?.body).toEqual({
      asOf: '2027-01-10',
      answers: { resident: 'yes', loans: 'no' },
    });
  });

  it('changes any answer from the list; a new follow-up is asked before the result', async () => {
    await toResult();
    press('obligation-answers-toggle');
    expect(screen.getByTestId('change-work').textContent).toContain('Без отговор');
    press('change-work');
    await questionIs('Как работи?');
    press('answer-work-freelance');
    await goOn();
    await questionIs('От коя дата работиш за себе си?');
    press('obligation-back');
    await screen.findByTestId('obligation-next');
  });

  it('goes on with the profile from the first open question', async () => {
    await toResult();
    press('obligation-resume');
    await questionIs('Как работи?');
    press('answer-work-employed');
    await goOn();
    await questionIs('Имаш ли невърнат заем?');
  });

  it('shows the first undecided entries, with the rest and their number one press away', async () => {
    const [one] = RESULT.undecided;
    const undecided = Array.from({ length: 7 }, (_, i) => ({ ...one, key: `open-${String(i)}` }));
    replies[`POST ${PACK}/obligations`] = { status: 200, body: { ...RESULT, undecided } };
    await toResult();
    expect(screen.queryByTestId('undecided-open-5')).toBeNull();
    expect(screen.getByTestId('obligation-more-undecided').textContent).toContain('7');
    press('obligation-more-undecided');
    expect(screen.getByTestId('undecided-open-6')).toBeTruthy();
    expect(screen.queryByTestId('obligation-more-undecided')).toBeNull();
  });

  it('starts again with nothing kept', async () => {
    await toResult();
    press('obligation-start-over');
    await questionIs('Живя ли в България?');
    expect(screen.getByTestId('answer-resident-yes').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('the yearly return', () => {
  it('is started here when it is required and supported', async () => {
    await toResult();
    press('obligation-start-return');
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/interview');
    });
    expect(calls.find((c) => c.route === 'POST /api/v1/cases')?.body).toEqual({
      country: 'BG',
      taxYear: 2026,
    });
    expect(chosenCase('u1')).toBe('case-1');
  });

  it('says so when it could not be opened', async () => {
    replies['POST /api/v1/cases'] = { status: 409, body: { code: 'jurisdiction_not_open' } };
    await toResult();
    press('obligation-start-return');
    expect((await screen.findByTestId('obligation-start-failed')).getAttribute('role')).toBe(
      'alert',
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it('is not offered when the app does not prepare that kind, and the page says it plainly', async () => {
    const obligations = RESULT.obligations.map((o) =>
      o.key === 'annual_return'
        ? { ...o, key: 'annual_return_trader', support: { level: 'no' as const, note: null } }
        : o,
    );
    replies[`POST ${PACK}/obligations`] = resultOf({ obligations });
    await toResult();
    expect(screen.queryByTestId('obligation-start-return')).toBeNull();
    expect(screen.getByTestId('obligation-annual-unsupported')).toBeTruthy();
  });

  it.each(['undecided', 'not_found'] as const)(
    'for "%s" shows the words of the engine and no way to start',
    async (status) => {
      const words = { bg: `Думи за ${status}`, en: status };
      replies[`POST ${PACK}/obligations`] = resultOf({ annualReturn: { status, text: words } });
      await toResult();
      expect(screen.getByTestId('obligation-annual-text').textContent).toBe(words.bg);
      expect(screen.queryByTestId('obligation-start-return')).toBeNull();
    },
  );
});

describe('an empty result', () => {
  it('claims no more than that nothing was found, and asks for the open questions first', async () => {
    replies[`POST ${PACK}/obligations`] = resultOf({
      obligations: [],
      undecided: [],
      hints: [],
      annualReturn: { status: 'undecided', text: { bg: 'Още не знаем.', en: 'Not known yet.' } },
    });
    await toResult();
    expect(screen.getByTestId('obligation-next-none').textContent).toContain('оставащите въпроси');
    expect(screen.queryByTestId('obligation-timeline')).toBeNull();
    expect(screen.queryByTestId('obligation-undecided')).toBeNull();
  });
});

describe('when the page cannot show anything', () => {
  it.each(['obligations_not_defined', 'not_found'])(
    '404 %s is "not yet", no error',
    async (code) => {
      replies[`GET ${PACK}/obligation-questions`] = { status: 404, body: { code } };
      phone();
      await screen.findByTestId('obligations-unavailable');
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );

  it('no open year is "not yet" too', async () => {
    replies['GET /api/v1/jurisdictions'] = {
      status: 200,
      body: { jurisdictions: [], default: null },
    };
    phone();
    expect(await screen.findByTestId('obligations-unavailable')).toBeTruthy();
  });

  it('a failed read can be tried again', async () => {
    replies[`GET ${PACK}/obligation-questions`] = { status: 400, body: { code: 'odd' } };
    phone();
    const alert = await screen.findByTestId('obligations-error');
    expect(alert.textContent).toBe('Не успяхме да заредим задълженията.');
    replies[`GET ${PACK}/obligation-questions`] = { status: 200, body: QUESTIONS_BODY };
    press('obligations-retry');
    await questionIs('Живя ли в България?');
  });

  it('offline keeps the answers, says so and works again after a retry', async () => {
    replies[`POST ${PACK}/obligations`] = 'throw';
    phone();
    await pressSoon('answer-resident-yes');
    await questionIs('Как работи?');
    press('obligation-see-result');
    expect((await screen.findByTestId('obligations-error')).textContent).toContain('Няма връзка');
    replies[`POST ${PACK}/obligations`] = { status: 200, body: RESULT };
    press('obligations-retry');
    await screen.findByTestId('obligation-next');
    expect(asked().at(-1)?.body).toEqual({ asOf: '2027-01-10', answers: { resident: 'yes' } });
  });

  it('goes back to the start while the flag is off, and asks the server nothing', async () => {
    setFlagOverride('portal.obligations', false);
    phone();
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
    expect(calls.map((c) => c.route)).not.toContain(`GET ${PACK}/obligation-questions`);
    expect(screen.queryByTestId('obligations-title')).toBeNull();
  });
});

let cache: QueryClient | undefined;
const cached = () =>
  JSON.stringify(
    cache
      ?.getQueryCache()
      .getAll()
      .map((q) => q.state.data),
  );

function Outside() {
  cache = useQueryClient();
  const { signOut } = useAuth();
  const { toggle } = useI18n();
  return (
    <>
      <button type="button" data-testid="sign-out" onClick={() => void signOut()} />
      <button type="button" data-testid="lang" onClick={toggle} />
    </>
  );
}

describe('the answers stay in memory', () => {
  it('writes none of them to the device, and forgets them at sign-out', async () => {
    renderDom(
      <>
        <Outside />
        <ObligationsScreen now={NOW} />
      </>,
    );
    await pressSoon('answer-resident-yes');
    await questionIs('Как работи?');
    for (const store of [localStorage, sessionStorage]) {
      expect(Object.entries(store).flat().join()).not.toContain('resident');
    }
    expect(cached()).toContain('"resident":"yes"');
    press('sign-out');
    await waitFor(() => {
      expect(screen.queryByTestId('obligation-question')).toBeNull();
    });
    expect(cached()).not.toContain('"resident":"yes"');
  });

  it('keeps them when the person leaves the page and comes back: the result opens', async () => {
    const { rerender } = renderDom(<ObligationsScreen now={NOW} />);
    await pressSoon('answer-resident-yes');
    await questionIs('Как работи?');
    const { Providers } = await import('../src/providers');
    rerender(<Providers>{null}</Providers>);
    rerender(
      <Providers>
        <ObligationsScreen now={NOW} />
      </Providers>,
    );
    await screen.findByTestId('obligation-next');
  });
});

const titles = () => screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent);

describe('accessibility and language', () => {
  it('has one level-1 heading and at most one primary button on the question and on the result', async () => {
    const { container } = phone();
    await questionIs('Живя ли в България?');
    expect(titles()).toEqual(['Живя ли в България?']);
    expect(hierarchyProblems(container)).toEqual([]);
    expect(screen.getByTestId('obligation-progress').getAttribute('aria-valuenow')).toBe('0');
    press('answer-resident-yes');
    await questionIs('Как работи?');
    press('obligation-see-result');
    await screen.findByTestId('obligation-next');
    expect(titles()).toEqual(['Моите задължения за 2026\u00a0г.']);
    expect(hierarchyProblems(container)).toEqual([]);
  });

  it('gives every button and link a name', async () => {
    await toResult();
    press('obligation-answers-toggle');
    for (const role of ['button', 'link'] as const) {
      for (const el of screen.getAllByRole(role)) {
        const name = el.getAttribute('aria-label') ?? el.textContent;
        expect(name.trim(), el.getAttribute('data-testid') ?? '').not.toBe('');
      }
    }
  });

  it('reads in English with no Bulgarian left, the law reference included', async () => {
    const { container } = renderDom(
      <>
        <Outside />
        <ObligationsScreen now={NOW} />
      </>,
    );
    await questionIs('Живя ли в България?');
    press('lang');
    await questionIs('Did you live in Bulgaria?');
    press('answer-resident-yes');
    await questionIs('How did you work?');
    press('obligation-see-result');
    await screen.findByTestId('obligation-next');
    press('obligation-answers-toggle');
    expect(container.textContent).not.toMatch(/\p{Script=Cyrillic}/u);
    expect(container.textContent).not.toMatch(/obligations\.\w/);
  });
});

describe('the ways in', () => {
  it('the account section and the Home link exist only while the flag is on', () => {
    const on = renderDom(
      <>
        <ObligationsSection />
        <SignedInHome me={{ id: 'u1', roles: ['TAX_USER'] }} />
      </>,
    );
    press('account-open-obligations');
    press('open-obligations');
    expect(router.push.mock.calls).toEqual([['/obligations'], ['/obligations']]);
    on.unmount();
    setFlagOverride('portal.obligations', false);
    renderDom(
      <>
        <ObligationsSection />
        <SignedInHome me={{ id: 'u1', roles: ['TAX_USER'] }} />
      </>,
    );
    expect(screen.queryByTestId('obligations-section')).toBeNull();
    expect(screen.queryByTestId('open-obligations')).toBeNull();
  });

  it('the desktop sidebar has the entry after Home when it is offered', () => {
    const onNavigate = vi.fn();
    renderDom(
      <TaxpayerFrameView
        framed
        optional={{ obligations: true }}
        pathname="/obligations"
        onNavigate={onNavigate}
        onSignOut={vi.fn()}
      >
        {null}
      </TaxpayerFrameView>,
    );
    const entries = screen.getAllByRole('listitem').map((e) => e.textContent);
    expect(entries.slice(0, 2)).toEqual(['Начало', 'Моите задължения']);
    expect(screen.getByTestId('taxpayer-top-section').textContent).toBe('Моите задължения');
    press('taxpayer-nav-obligations');
    expect(onNavigate).toHaveBeenCalledWith('/obligations');
  });
});
