// @vitest-environment jsdom
import type { AdvanceTaxResult } from '@taxfiller/api-types';
import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameInset } from '../src/components/contentWidth';
import { AdvanceTaxScreen } from '../src/features/advanceTax/components/AdvanceTaxScreen';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { SignedInHome } from '../src/features/home/components/SignedInHome';
import { ObligationsScreen } from '../src/features/obligations/components/ObligationsScreen';
import { TaxpayerFrameView } from '../src/features/taxpayerFrame';
import { createFakePlatform } from '../src/platform/testing';
import { PlatformProvider } from '../src/platform/PlatformProvider';
import { useAuth, useI18n } from '../src/providers';
import { size } from '../src/theme/tokens';
import { LAYOUT, quarterResult, resultOf } from './advanceTaxFixtures';
import { renderDom as renderApp } from './dom';
import { QUESTIONS_BODY, RESULT as OBLIGATIONS, dateOf, obligation } from './obligationFixtures';
import { dangerWithoutConfirm, hierarchyProblems } from './support/buttonHierarchy';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), navigate: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  usePathname: () => '/advance-tax',
}));

type Reply = { status: number; body: unknown } | 'throw';

const PACK = '/api/v1/jurisdictions/BG/2026';
const COMPUTE = `POST ${PACK}/advance-tax`;
const FORM = `GET ${PACK}/advance-tax/layout`;
const NOW = () => new Date('2026-07-10T09:00:00Z');

let calls: { route: string; body: unknown }[];
let replies: Record<string, Reply>;
let platform: ReturnType<typeof createFakePlatform>;

const renderDom = (element: ReactElement) =>
  renderApp(<PlatformProvider adapters={platform}>{element}</PlatformProvider>);

const answer = (result: AdvanceTaxResult): Reply => ({ status: 200, body: result });

beforeEach(() => {
  calls = [];
  platform = createFakePlatform();
  for (const spy of Object.values(router)) spy.mockClear();
  setFlagOverride('portal.advance_tax', true);
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/jurisdictions': {
      status: 200,
      body: { jurisdictions: [], default: { country: 'BG', taxYear: 2026 } },
    },
    [FORM]: { status: 200, body: LAYOUT },
    [COMPUTE]: answer(resultOf()),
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
  setFlagOverride('portal.advance_tax', undefined);
  setFlagOverride('portal.obligations', undefined);
  vi.unstubAllGlobals();
});

const press = (id: string) => fireEvent.click(screen.getByTestId(id));
const pressSoon = async (id: string) => fireEvent.click(await screen.findByTestId(id));
const typeIn = (id: string, value: string) => {
  fireEvent.change(screen.getByTestId(id), { target: { value } });
};
const textOf = (id: string) => screen.getByTestId(id).textContent;
const textSoon = async (id: string) => (await screen.findByTestId(id)).textContent;
const computed = () => calls.filter((c) => c.route === COMPUTE).map((c) => c.body);

const phone = () => renderDom(<AdvanceTaxScreen now={NOW} />);

/** Adds an income in the editor that [opener] opens, and waits for the form. */
async function addIncome(kind: string, amount: string, opener = 'advance-tax-add-income') {
  await pressSoon(opener);
  press(`kind-${kind}`);
  typeIn('income-amount', amount);
  press('income-withheld-no');
  press('income-save');
  await screen.findByTestId('advance-tax-compute');
}

async function toResult() {
  await addIncome('401', '12000');
  press('advance-tax-compute');
  await screen.findByTestId('advance-tax-owed');
}

describe('the form', () => {
  it('opens on the quarter whose date comes next and says by when', async () => {
    phone();
    expect((await screen.findByTestId('advance-tax-quarter-2')).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(textOf('advance-tax-due')).toBe('Декларира се и се плаща до 31.07.2026 (петък).');
    expect(textOf('advance-tax-private')).toContain('Не записваме тези суми');
    press('advance-tax-quarter-1');
    expect((await screen.findByTestId('advance-tax-passed')).textContent).toContain('минал');
    expect(screen.queryByTestId('advance-tax-earlier')).toBeNull();
  });

  it('explains the fourth quarter and asks nothing for it', async () => {
    phone();
    await pressSoon('advance-tax-quarter-4');
    expect(await textSoon('advance-tax-none-due')).toContain('няма авансов данък');
    expect(screen.queryByTestId('advance-tax-compute')).toBeNull();
    expect(screen.queryByTestId('advance-tax-add-income')).toBeNull();
  });

  it('adds an income found by plain words, with its statutory expenses', async () => {
    phone();
    await pressSoon('advance-tax-add-income');
    typeIn('income-search', 'апартамент');
    expect(screen.queryByTestId('kind-306')).toBeNull();
    expect(textOf('kind-401')).toContain('Разходи по закон, без документи: 10%');
    press('kind-401');
    typeIn('income-amount', '1 200,5');
    press('income-withheld-no');
    press('income-save');
    expect(await textSoon('income-amount-q2-1')).toBe('1\u00a0200,50\u00a0€');
    expect(textOf('income-q2-1')).toContain('Данъкът не е удържан.');
  });

  it('says what is missing in an income and keeps what is typed', async () => {
    phone();
    await pressSoon('advance-tax-add-income');
    typeIn('income-amount', 'сто');
    press('income-save');
    const errors = (await screen.findAllByRole('alert')).map((e) => e.textContent);
    expect(errors).toEqual([
      'Избери вид доход.',
      'Провери сумата, например 1234,50.',
      'Отговори дали е удържан данък.',
    ]);
    expect(screen.getByTestId<HTMLInputElement>('income-amount').value).toBe('сто');
    typeIn('income-search', 'zzz');
    expect(textOf('income-no-kind')).toContain('Няма такъв вид');
  });

  it('changes an income and removes it only after a confirmation', async () => {
    phone();
    await addIncome('306', '500');
    press('income-edit-q2-1');
    expect(textOf('income-title')).toBe('Промени дохода');
    expect(screen.getByTestId<HTMLInputElement>('income-amount').value).toBe('500,00');
    typeIn('income-amount', '700');
    press('income-withheld-yes');
    typeIn('income-withheld-amount', '52,50');
    press('income-save');
    expect(await textSoon('income-q2-1')).toContain('Данъкът е удържан от платеца.');
    press('income-edit-q2-1');
    press('income-remove');
    expect(screen.getByTestId('income-title')).toBeTruthy();
    press('confirm-income-remove-yes');
    expect(await textSoon('advance-tax-no-income')).toBe('Още няма добавен доход.');
  });
});

describe('what is sent', () => {
  it('needs an income and correct amounts before it asks the engine', async () => {
    phone();
    await pressSoon('advance-tax-compute');
    expect(await textSoon('advance-tax-no-income')).toBe('Добави поне един доход.');
    expect(screen.getByTestId('advance-tax-fix').getAttribute('role')).toBe('alert');
    await addIncome('401', '900');
    typeIn('contributions-2', 'x');
    press('advance-tax-compute');
    expect(await textSoon('field-error')).toBe('Провери сумата, например 1234,50.');
    expect(computed()).toEqual([]);
  });

  it('sends the quarter and what is known of the earlier ones', async () => {
    phone();
    await addIncome('401', '900');
    typeIn('contributions-2', '0');
    typeIn('paid-1', '50');
    await waitFor(() => {
      expect(screen.getByTestId<HTMLInputElement>('paid-1').value).toBe('50');
    });
    press('advance-tax-compute');
    await screen.findByTestId('advance-tax-owed');
    const incomes = [
      { kind: '401', amount: '900.00', payerWithholds: false, withheld: null, ref: 'q2-1' },
    ];
    expect(computed()).toEqual([
      {
        quarters: [
          { quarter: 1, paid: '50.00' },
          { quarter: 2, incomes, contributions: '0.00' },
        ],
      },
    ]);
  });

  it('takes the incomes of an earlier quarter, or that there were none', async () => {
    phone();
    await addIncome('306', '100', 'earlier-add-1');
    expect(await screen.findByTestId('income-q1-1')).toBeTruthy();
    expect(screen.getByTestId('contributions-1')).toBeTruthy();
    expect(screen.queryByTestId('earlier-none-1')).toBeNull();
    press('income-edit-q1-1');
    press('income-remove');
    press('confirm-income-remove-yes');
    await pressSoon('earlier-none-1');
    await waitFor(() => {
      expect(screen.getByTestId('earlier-none-1').getAttribute('aria-checked')).toBe('true');
    });
    expect(screen.queryByTestId('earlier-add-1')).toBeNull();
  });

  it('forgets everything after a confirmation', async () => {
    phone();
    await addIncome('306', '100');
    press('advance-tax-start-over');
    press('confirm-advance-tax-start-over-yes');
    expect(await textSoon('advance-tax-no-income')).toBe('Още няма добавен доход.');
  });
});

const finding = (code: string, severity: 'WARNING' | 'BLOCKS_FILING', ref: string) => ({
  code,
  severity,
  ref,
  field: null,
  text: { bg: `Проблем ${code}.`, en: `Problem ${code}.` },
  legalRef: null,
});

describe('the result', () => {
  it('says first what is owed and by when, then how, the year, the form and the filing', async () => {
    phone();
    await toResult();
    expect(textOf('advance-tax-to-pay')).toBe('За плащане: 1\u00a0020,00\u00a0€');
    expect(textOf('advance-tax-result-due')).toContain('до 31.07.2026 (петък)');
    expect(textOf('step-line-q2-1')).toContain('-1\u00a0200,00\u00a0€');
    expect(textOf('step-line-q2-1')).toContain('Основание: Закон чл. 31');
    expect(textOf('step-tax-rent')).toContain('Данък (10%)');
    expect(textOf('year-tax')).toContain('1\u00a0520,00\u00a0€');
    expect(textOf('advance-tax-how')).toContain('портала на НАП');
    expect(textOf('advance-tax-no-file')).toBe('Файл не се създава.');
    expect(textOf('advance-tax-verify-rounding')).toContain('закръгляне');
    expect(textOf('advance-tax-not-checked-interest')).toContain('Лихвата');
    expect(textOf('advance-tax-not-advice')).toContain('не данъчна консултация');
    expect(screen.queryByTestId('step-paid')).toBeNull();
  });

  it('copies an amount of the form as the engine wrote it, and only an amount', async () => {
    phone();
    await toResult();
    expect(textOf('cell-filer')).toContain('Част I, ред 2');
    expect(screen.queryByTestId('copy-filer')).toBeNull();
    expect(textOf('cell-tax_art_44')).toContain('Провери мястото');
    press('copy-tax_art_44');
    await waitFor(() => {
      expect(textOf('copy-tax_art_44')).toBe('Копирано');
    });
    expect(platform.copied).toEqual(['1020.00']);
    await waitFor(() => {
      expect(textOf('announcer')).toBe('Копирано');
    });
  });

  it('says so when copying does not work', async () => {
    platform.next.copyWorks = false;
    phone();
    await toResult();
    press('copy-tax_art_44');
    expect(await textSoon('copy-failed-tax_art_44')).toContain('Не успяхме да копираме');
  });

  it('shows what was paid already and what is left', async () => {
    const sums = { ...quarterResult().sums, paid: '1000.00' };
    replies[COMPUTE] = answer(resultOf({ sums, toPay: '20.00' }));
    phone();
    await toResult();
    expect(textOf('advance-tax-partly')).toContain('1\u00a0000,00\u00a0€ вече са платени');
    expect(textOf('step-left')).toBe('Остава за плащане20,00\u00a0€');
  });

  it('says that nothing is owed, without a date, a form or a filing', async () => {
    replies[COMPUTE] = answer(
      resultOf({ status: 'NOTHING_OWED', toPay: '0.00', cells: [], groups: [] }),
    );
    phone();
    await toResult();
    expect(textOf('advance-tax-to-pay')).toBe('Няма нищо за плащане');
    for (const id of ['advance-tax-result-due', 'advance-tax-cells', 'advance-tax-how']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
  });

  it('puts what stops the filing before the warnings, each with what it is about', async () => {
    const findings = [
      finding('late', 'WARNING', '2026-Q1'),
      finding('clash', 'BLOCKS_FILING', 'q2-1'),
    ];
    replies[COMPUTE] = answer(resultOf({}, { blocked: true, findings }));
    phone();
    await toResult();
    expect(screen.getByTestId('advance-tax-blocked').getAttribute('role')).toBe('alert');
    const words = textOf('advance-tax-findings');
    expect(words.indexOf('Проблем clash.')).toBeLessThan(words.indexOf('Проблем late.'));
    expect(textOf('finding-clash')).toContain('Наем на недвижимо имущество');
    expect(textOf('finding-late')).toContain('Първо тримесечие');
  });

  it('goes back to the form with everything kept', async () => {
    phone();
    await toResult();
    press('advance-tax-back');
    expect(await screen.findByTestId('income-q2-1')).toBeTruthy();
  });
});

describe('when the page cannot show anything', () => {
  it('says that the year is not there yet', async () => {
    replies[FORM] = { status: 404, body: { code: 'not_found' } };
    phone();
    expect(await textSoon('advance-tax-unavailable')).toContain('Още не можем');
  });

  it('offline says so, keeps the amounts and works after a retry', async () => {
    replies[COMPUTE] = 'throw';
    phone();
    await addIncome('401', '900');
    press('advance-tax-compute');
    expect(await textSoon('advance-tax-error')).toContain('Няма връзка');
    replies[COMPUTE] = answer(resultOf());
    press('advance-tax-retry');
    expect(await screen.findByTestId('advance-tax-owed')).toBeTruthy();
  });

  it('goes back to the start while the flag is off', async () => {
    setFlagOverride('portal.advance_tax', false);
    phone();
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
    expect(screen.queryByTestId('advance-tax-title')).toBeNull();
  });
});

function Controls({ hold }: Readonly<{ hold: (queries: QueryClient) => void }>) {
  const { toggle } = useI18n();
  const { signOut } = useAuth();
  hold(useQueryClient());
  return (
    <>
      <button data-testid="switch-language" onClick={toggle} />
      <button data-testid="leave" onClick={() => void signOut()} />
    </>
  );
}

/** Everything the query cache holds, as text. */
const heldBy = (queries: QueryClient): string =>
  JSON.stringify(
    queries
      .getQueryCache()
      .getAll()
      .map((q) => q.state.data),
  );

describe('the amounts stay in memory', () => {
  it('writes none of them to the device, and forgets them at sign-out', async () => {
    let queries = new QueryClient();
    renderDom(
      <>
        <Controls
          hold={(q) => {
            queries = q;
          }}
        />
        <AdvanceTaxScreen now={NOW} />
      </>,
    );
    await addIncome('401', '7654.32');
    expect(heldBy(queries)).toContain('7654.32');
    const stored = JSON.stringify([
      Object.entries(window.localStorage),
      Object.entries(window.sessionStorage),
    ]);
    expect(stored).not.toContain('7654');
    press('leave');
    await waitFor(() => {
      expect(heldBy(queries)).not.toContain('7654.32');
    });
  });
});

const mainHeadings = () => screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent);

/** No Bulgarian letter and no message key left on the page. */
function expectEnglish(root: Element) {
  expect(root.textContent).not.toMatch(/\p{Script=Cyrillic}/u);
  expect(root.textContent).not.toMatch(/advanceTax\.\w/);
}

describe('accessibility and language', () => {
  it('has one level-1 heading, one primary button at most and a confirmation for every deletion', async () => {
    const { container } = phone();
    await addIncome('401', '900');
    expect(mainHeadings()).toEqual(['Авансов данък за 2026\u00a0г.']);
    expect(hierarchyProblems(container)).toEqual([]);
    expect(dangerWithoutConfirm(container)).toEqual([]);
    press('income-edit-q2-1');
    expect(mainHeadings()).toEqual(['Промени дохода']);
    expect(hierarchyProblems(container)).toEqual([]);
    expect(dangerWithoutConfirm(container)).toEqual([]);
    press('income-save');
    await pressSoon('advance-tax-compute');
    await screen.findByTestId('advance-tax-owed');
    expect(mainHeadings()).toEqual(['Авансов данък за 2026\u00a0г.']);
    expect(hierarchyProblems(container)).toEqual([]);
  });

  it('gives every button and link its own name', async () => {
    phone();
    await toResult();
    const names = [...screen.getAllByRole('button'), ...screen.queryAllByRole('link')].map(
      (b) => b.getAttribute('aria-label') ?? b.textContent,
    );
    expect(names.every((n) => n.trim() !== '')).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it('reads in English with no Bulgarian left, the law references included', async () => {
    const { container } = renderDom(
      <>
        <Controls hold={() => undefined} />
        <AdvanceTaxScreen now={NOW} />
      </>,
    );
    press('switch-language');
    await screen.findByTestId('advance-tax-compute');
    expectEnglish(container);
    press('advance-tax-add-income');
    expectEnglish(container);
    press('income-back');
    await toResult();
    expectEnglish(container);
  });

  it('stands in two columns inside the desktop frame', async () => {
    renderDom(
      <FrameInset inset={size.sidebar}>
        <AdvanceTaxScreen now={NOW} />
      </FrameInset>,
    );
    await toResult();
    expect(screen.getByTestId('advance-tax-columns')).toBeTruthy();
  });
});

const ME = { id: 'u1', roles: ['TAX_USER'] };

/** An answer of My obligations with the advance tax in it. */
const withAdvance = (periods: string[]) => ({
  status: 200,
  body: {
    ...OBLIGATIONS,
    obligations: [
      obligation('advance_tax', {
        recurrence: 'quarter',
        dates: periods.map((period, i) => dateOf(`2027-0${String(i + 4)}-30`, { period })),
        documents: [
          {
            docType: 'form',
            title: { bg: 'Декларация', en: 'Return' },
            known: true,
            certain: true,
          },
          {
            docType: 'lease',
            title: { bg: 'Договор', en: 'Lease' },
            known: true,
            certain: false,
          },
        ],
        support: { level: 'partly', note: { bg: 'Още не я подготвяме.', en: 'Not yet.' } },
      }),
    ],
  },
});

describe('the ways in', () => {
  it('the card of My obligations opens it on its own quarter, and Home offers it from then on', async () => {
    setFlagOverride('portal.obligations', true);
    replies[`GET ${PACK}/obligation-questions`] = { status: 200, body: QUESTIONS_BODY };
    replies[`POST ${PACK}/obligations`] = withAdvance(['2026-Q1']);
    renderDom(
      <>
        <ObligationsScreen now={NOW} />
        <SignedInHome me={ME} />
        <AdvanceTaxScreen now={NOW} />
      </>,
    );
    await screen.findByTestId('advance-tax-quarter-2');
    expect(screen.queryByTestId('open-advance-tax')).toBeNull();
    await pressSoon('answer-resident-yes');
    await waitFor(() => {
      expect(textOf('obligation-question')).toBe('Как работи?');
    });
    press('obligation-see-result');
    const card = await screen.findByTestId('obligation-advance_tax');
    expect(card.textContent).toContain('Изчисляваме го тук');
    expect(card.textContent).not.toContain('Още не я подготвяме');
    expect(textOf('prepare-advance_tax')).toBe('Какво да приготвишДекларация');
    expect(textOf('prepare-maybe-advance_tax')).toBe(
      'Може да потрябва, зависи от въпрос без отговорДоговор',
    );
    press('obligation-calculate');
    expect(router.push).toHaveBeenCalledWith('/advance-tax');
    await waitFor(() => {
      expect(screen.getByTestId('advance-tax-quarter-1').getAttribute('aria-pressed')).toBe('true');
    });
    fireEvent.click(await screen.findByTestId('open-advance-tax'));
    expect(router.push).toHaveBeenCalledTimes(2);
  });

  it('Home offers it to everyone while My obligations is off, and to nobody while its flag is off', () => {
    setFlagOverride('portal.obligations', false);
    const on = renderDom(<SignedInHome me={ME} />);
    press('open-advance-tax');
    expect(router.push).toHaveBeenCalledWith('/advance-tax');
    on.unmount();
    setFlagOverride('portal.advance_tax', false);
    renderDom(<SignedInHome me={ME} />);
    expect(screen.queryByTestId('open-advance-tax')).toBeNull();
  });

  it('the desktop sidebar has it after My obligations', () => {
    const onNavigate = vi.fn();
    renderDom(
      <TaxpayerFrameView
        framed
        optional={{ obligations: true, advanceTax: true }}
        pathname="/advance-tax"
        onNavigate={onNavigate}
        onSignOut={vi.fn()}
      >
        {null}
      </TaxpayerFrameView>,
    );
    const entries = screen.getAllByRole('listitem').map((e) => e.textContent);
    expect(entries.slice(0, 3)).toEqual(['Начало', 'Моите задължения', 'Авансов данък']);
    expect(textOf('taxpayer-top-section')).toBe('Авансов данък');
    press('taxpayer-nav-advanceTax');
    expect(onNavigate).toHaveBeenCalledWith('/advance-tax');
  });
});
