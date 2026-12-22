// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ApiError } from '../src/api/client';
import type { QuestionnaireApi } from '../src/features/clientQuestionnaire/api/questionnaireApi';
import { QuestionnaireHomeCard } from '../src/features/clientQuestionnaire/components/QuestionnaireHomeCard';
import { QuestionnaireReviewScreen } from '../src/features/clientQuestionnaire/components/QuestionnaireReviewScreen';
import { QuestionnaireScreen } from '../src/features/clientQuestionnaire/components/QuestionnaireScreen';
import {
  answerText,
  lockReasonOf,
  sectionOf,
} from '../src/features/clientQuestionnaire/model/questionnaire';
import type {
  QuestionnaireInterview,
  QuestionnaireProgress,
  QuestionnaireReview,
} from '../src/features/clientQuestionnaire/model/questionnaire';
import { ClientQuestionnaire } from '../src/features/firm/components/ClientQuestionnaire';
import { setFlagOverride } from '../src/features/flags/useFlag';
import type { Question } from '../src/interview/types';
import { HomeScreen } from '../src/features/portal/components/HomeScreen';
import { renderDom } from './dom';
import { fakePortalApi, renderPortal } from './portalFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const click = (id: string) => {
  fireEvent.click(dom.getByTestId(id));
};
const problem = (status: number, code: string, details: Record<string, unknown> = {}) => {
  const error = new ApiError(status, code);
  error.details = details;
  return error;
};

const question: Question = {
  key: 'S2',
  block: 'situation',
  type: 'SINGLE',
  text: { bg: 'Живеете ли в България?', en: 'Do you live in Bulgaria?' },
  options: [
    { value: 'yes', label: { bg: 'Да', en: 'Yes' } },
    { value: 'no', label: { bg: 'Не', en: 'No' } },
  ],
};
const blocks = [
  { key: 'situation', title: { bg: 'Ситуация', en: 'Situation' }, state: 'current' as const },
  { key: 'rent', title: { bg: 'Наем', en: 'Rent' }, state: 'todo' as const },
];
const interview = (over: Partial<QuestionnaireInterview['step']> = {}): QuestionnaireInterview =>
  ({
    case: { id: 'case-1', taxYear: 2026, status: 'draft', version: 3, currency: 'EUR' },
    step: {
      schemaVersion: 1,
      question,
      done: false,
      progress: { answered: 0, total: 4 },
      blocks,
      ...over,
    },
    answers: {},
  }) as unknown as QuestionnaireInterview;

const progress = (over: Partial<QuestionnaireProgress> = {}): QuestionnaireProgress => ({
  caseId: 'case-1',
  taxYear: 2026,
  status: 'draft',
  version: 3,
  blocks,
  answered: 1,
  total: 4,
  complete: false,
  submittedAt: null,
  locked: false,
  lockReason: null,
  ...over,
});
const review = (over: Partial<QuestionnaireProgress> = {}): QuestionnaireReview => ({
  progress: progress(over),
  currency: 'EUR',
  sections: [
    {
      key: 'situation',
      title: { bg: 'Ситуация', en: 'Situation' },
      state: 'current',
      answers: [
        {
          key: 'S2',
          type: 'SINGLE',
          text: question.text,
          value: 'yes',
          choices: [{ bg: 'Да', en: 'Yes' }],
        },
        {
          key: 'R1',
          type: 'MONEY',
          text: { bg: 'Наем', en: 'Rent' },
          value: '1200.50',
          choices: null,
        },
      ],
    },
    { key: 'rent', title: { bg: 'Наем', en: 'Rent' }, state: 'todo', answers: [] },
  ],
});

type Mocks = { [K in keyof QuestionnaireApi]: Mock };
const never = () => vi.fn(() => Promise.reject(new Error('not faked')));
function fakeApi(over: Partial<Mocks> = {}): Mocks {
  return {
    opening: never(),
    progress: never(),
    start: never(),
    interview: never(),
    answer: never(),
    review: never(),
    submit: never(),
    ...over,
  };
}

beforeEach(() => {
  router.push.mockClear();
  setFlagOverride('portal.questionnaire', true);
});
afterEach(() => {
  setFlagOverride('portal.questionnaire', undefined);
});

describe('the flag', () => {
  it('off: the questionnaire and the review go back home, the Home card and the firm card are absent', () => {
    setFlagOverride('portal.questionnaire', false);
    const api = fakeApi();
    const first = renderDom(createElement(QuestionnaireScreen, { api }));
    expect(dom.getByTestId('redirect').getAttribute('data-href')).toContain('/portal');
    first.unmount();
    const second = renderDom(createElement(QuestionnaireReviewScreen, { api }));
    expect(dom.getByTestId('redirect')).toBeTruthy();
    second.unmount();
    renderDom(
      createElement(
        'div',
        null,
        createElement(QuestionnaireHomeCard),
        createElement(ClientQuestionnaire, { clientId: 'c1' }),
      ),
    );
    expect(dom.queryByTestId('questionnaire-home')).toBeNull();
    expect(dom.queryByTestId('client-questionnaire')).toBeNull();
    expect(api.progress).not.toHaveBeenCalled();
  });

  it('on: the Home card opens the questionnaire', () => {
    renderDom(createElement(QuestionnaireHomeCard));
    click('questionnaire-home-open');
    expect(router.push).toHaveBeenCalledWith('/portal/return/questionnaire');
  });
});

const notStarted = () => problem(404, 'questionnaire_not_started');

describe('the grant screen before the first question', () => {
  it('says what the firm will see, then starts for the open year', async () => {
    const api = fakeApi({
      progress: vi.fn().mockRejectedValueOnce(notStarted()).mockResolvedValue(progress()),
      opening: vi.fn().mockResolvedValue({ year: 2026, country: 'BG' }),
      start: vi.fn().mockResolvedValue({ id: 'case-1' }),
      interview: vi.fn().mockResolvedValue(interview()),
    });
    renderDom(createElement(QuestionnaireScreen, { api }));
    expect((await dom.findByTestId('q-intro-share')).textContent).toContain('Фирмата ще вижда');
    click('q-start');
    await dom.findByTestId('q-step');
    expect(api.start).toHaveBeenCalledWith(2026, 'BG');
  });

  it('a missing firm grant is explained and nothing starts', async () => {
    const api = fakeApi({
      progress: vi.fn().mockRejectedValue(notStarted()),
      opening: vi.fn().mockResolvedValue({ year: 2026, country: 'BG' }),
      start: vi.fn().mockRejectedValue(problem(409, 'grant_required')),
    });
    renderDom(createElement(QuestionnaireScreen, { api }));
    await dom.findByTestId('q-intro');
    click('q-start');
    expect((await dom.findByTestId('q-start-error')).textContent).toContain('достъпа');
    expect(dom.queryByTestId('q-step')).toBeNull();
  });
});

describe('the questions, section by section', () => {
  it('a question page scrolls inside the frame, so a long list of answers is not left under the bottom tab bar (AF63, axe target-size)', async () => {
    const api = fakeApi({
      progress: vi.fn().mockResolvedValue(progress()),
      interview: vi.fn().mockResolvedValue(interview()),
    });
    renderDom(createElement(QuestionnaireScreen, { api }));
    const step = await dom.findByTestId('q-step');
    expect(dom.getByTestId('screen-scroll').contains(step)).toBe(true);
  });

  it('shows the section line and the sections, and an answer moves to the next question', async () => {
    const next = interview({
      question: {
        ...question,
        key: 'R1',
        block: 'rent',
        type: 'NUMBER',
        text: { bg: 'Колко?', en: 'How many?' },
      },
      previous: 'S2',
      blocks: [
        { key: 'situation', title: { bg: 'Ситуация', en: 'Situation' }, state: 'done' },
        { key: 'rent', title: { bg: 'Наем', en: 'Rent' }, state: 'current' },
      ],
    });
    const api = fakeApi({
      progress: vi.fn().mockResolvedValue(progress()),
      interview: vi.fn().mockResolvedValue(interview()),
      answer: vi.fn().mockResolvedValue(next),
    });
    renderDom(createElement(QuestionnaireScreen, { api }));
    expect((await dom.findByTestId('q-section-line')).textContent).toBe('Част 1 от 2: Ситуация');
    expect(dom.getByTestId('q-sections').getAttribute('role')).toBe('list');
    click('option-yes');
    await waitFor(() => {
      expect(api.answer).toHaveBeenCalledWith('S2', 'yes', 3);
    });
    await waitFor(() => {
      expect(dom.getByTestId('q-section-line').textContent).toBe('Част 2 от 2: Наем');
    });
    expect(dom.getByTestId('q-back')).toBeTruthy();
  });

  it('a required answer that is empty is refused on the screen and not sent', async () => {
    const api = fakeApi({
      progress: vi.fn().mockResolvedValue(progress()),
      interview: vi
        .fn()
        .mockResolvedValue(interview({ question: { ...question, type: 'NUMBER', options: [] } })),
      answer: vi.fn(),
    });
    renderDom(createElement(QuestionnaireScreen, { api }));
    await dom.findByTestId('q-step');
    click('continue');
    await dom.findByTestId('field-error');
    expect(api.answer).not.toHaveBeenCalled();
  });

  it('Back opens the previous question; "save and finish later" leaves for Home', async () => {
    const api = fakeApi({
      progress: vi.fn().mockResolvedValue(progress()),
      interview: vi.fn().mockResolvedValue(interview({ previous: 'S1' })),
    });
    renderDom(createElement(QuestionnaireScreen, { api }));
    await dom.findByTestId('q-step');
    click('q-back');
    await waitFor(() => {
      expect(api.interview).toHaveBeenLastCalledWith('S1');
    });
    click('q-later');
    expect(router.push).toHaveBeenCalledWith('/portal');
  });

  it('opening it again continues at the question the server names, or at a changed one', async () => {
    const api = fakeApi({
      progress: vi.fn().mockResolvedValue(progress()),
      interview: vi.fn().mockResolvedValue(interview()),
    });
    renderDom(createElement(QuestionnaireScreen, { api, at: 'S2' }));
    await dom.findByTestId('q-step');
    expect(api.start).not.toHaveBeenCalled();
    expect(api.interview).toHaveBeenCalledWith('S2');
  });

  it('an answer refused because the return went for approval turns the screen locked, with the reason', async () => {
    const api = fakeApi({
      progress: vi.fn().mockResolvedValue(progress()),
      interview: vi.fn().mockResolvedValue(interview()),
      answer: vi.fn().mockRejectedValue(problem(409, 'answers_locked', { reason: 'approved' })),
      review: vi.fn().mockResolvedValue(review({ locked: true, lockReason: 'sent_for_approval' })),
    });
    renderDom(createElement(QuestionnaireScreen, { api }));
    await dom.findByTestId('q-step');
    click('option-no');
    expect((await dom.findByTestId('q-locked')).textContent).toContain('Одобри');
    expect(dom.queryByTestId('q-step')).toBeNull();
  });

  it('a questionnaire that is locked when opened shows the answers read only with the reason', async () => {
    const api = fakeApi({
      progress: vi.fn().mockResolvedValue(progress({ locked: true, lockReason: 'filed' })),
      review: vi.fn().mockResolvedValue(review({ locked: true, lockReason: 'filed' })),
    });
    renderDom(createElement(QuestionnaireScreen, { api }));
    expect((await dom.findByTestId('q-locked')).textContent).toContain('подадена');
    await dom.findByTestId('q-answers');
    expect(dom.queryByTestId('q-change-S2')).toBeNull();
  });
});

describe('the review page', () => {
  it('lists the answers by section with Change links, amounts with the currency', async () => {
    const api = fakeApi({ review: vi.fn().mockResolvedValue(review()) });
    renderDom(createElement(QuestionnaireReviewScreen, { api }));
    await dom.findByTestId('q-review');
    expect(dom.getByTestId('q-answer-S2').textContent).toContain('Да');
    expect(dom.getByTestId('q-answer-R1').textContent).toMatch(/1\s?200[.,]50/);
    click('q-change-S2');
    expect(router.push).toHaveBeenCalledWith('/portal/return/questionnaire?at=S2');
  });

  it('cannot send while a required question is open, and offers to continue', async () => {
    const api = fakeApi({ review: vi.fn().mockResolvedValue(review()), submit: vi.fn() });
    renderDom(createElement(QuestionnaireReviewScreen, { api }));
    await dom.findByTestId('q-review');
    expect(dom.getByTestId('q-not-complete')).toBeTruthy();
    expect(dom.getByTestId<HTMLButtonElement>('q-send').disabled).toBe(true);
    expect(dom.getByTestId('q-continue')).toBeTruthy();
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('sends when complete, then reads the review again', async () => {
    const api = fakeApi({
      review: vi.fn().mockResolvedValue(review({ complete: true })),
      submit: vi.fn().mockResolvedValue(undefined),
    });
    renderDom(createElement(QuestionnaireReviewScreen, { api }));
    await dom.findByTestId('q-review');
    click('q-send');
    await waitFor(() => {
      expect(api.submit).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(api.review).toHaveBeenCalledTimes(2);
    });
  });

  it('locked: no Change links, no send, the reason is said', async () => {
    const api = fakeApi({
      review: vi
        .fn()
        .mockResolvedValue(review({ complete: true, locked: true, lockReason: 'approved' })),
    });
    renderDom(createElement(QuestionnaireReviewScreen, { api }));
    expect((await dom.findByTestId('q-locked')).textContent).toContain('Одобри');
    expect(dom.queryByTestId('q-send')).toBeNull();
    expect(dom.queryByTestId('q-change-S2')).toBeNull();
  });

  it('not started: goes to the questionnaire', async () => {
    const api = fakeApi({
      review: vi.fn().mockRejectedValue(problem(404, 'questionnaire_not_started')),
    });
    renderDom(createElement(QuestionnaireReviewScreen, { api }));
    expect((await dom.findByTestId('redirect')).getAttribute('data-href')).toContain(
      'questionnaire',
    );
  });
});

describe('the firm side', () => {
  it('shows her progress and answers, read only', async () => {
    const reader = vi.fn().mockResolvedValue(review({ submittedAt: '2027-01-10T08:00:00Z' }));
    const { Providers } = await import('../src/providers');
    expect(Providers).toBeTruthy();
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(JSON.stringify(await reader()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    renderDom(createElement(ClientQuestionnaire, { clientId: 'c1' }));
    await dom.findByTestId('firm-q-summary');
    expect(dom.getByTestId('firm-q-summary').textContent).toContain('1 от 4');
    expect(dom.queryByTestId('q-change-S2')).toBeNull();
  });
});

describe('the model', () => {
  it('reads an unknown lock reason as the first lock', () => {
    expect(lockReasonOf('nonsense')).toBe('sent_for_approval');
    expect(lockReasonOf('filed')).toBe('filed');
  });

  it('numbers the section from the current block', () => {
    expect(sectionOf(blocks)).toEqual({ n: 1, count: 2 });
    expect(sectionOf(blocks, 'rent')).toEqual({ n: 2, count: 2 });
  });

  it('writes an answer as text', () => {
    expect(answerText({ type: 'MONEY', value: '10.5', choices: null }, 'EUR', 'en')).toContain(
      '10',
    );
    expect(answerText({ type: 'X', value: true, choices: null }, null, 'en')).toBe('Yes');
    expect(answerText({ type: 'X', value: null, choices: null }, null, 'en')).toBeUndefined();
  });
});

const home = () => fakePortalApi({ home: vi.fn().mockResolvedValue({ todos: [] }) });

describe('the portal Home screen', () => {
  it('shows the questionnaire card with the flag on', async () => {
    renderPortal(<HomeScreen />, home());
    await dom.findByTestId('questionnaire-home');
    click('questionnaire-home-open');
    expect(router.push).toHaveBeenCalledWith('/portal/return/questionnaire');
  });

  it('does not show it with the flag off', async () => {
    setFlagOverride('portal.questionnaire', false);
    renderPortal(<HomeScreen />, home());
    await dom.findByTestId('home-empty');
    expect(dom.queryByTestId('questionnaire-home')).toBeNull();
  });
});

const h1s = () => dom.getAllByRole('heading', { level: 1 }).length;

describe('headings and landmarks of the questionnaire screens', () => {
  it('the intro, the review and the locked screen each have one page title, and the cards are h2', async () => {
    const intro = renderDom(
      createElement(QuestionnaireScreen, {
        api: fakeApi({
          progress: vi.fn().mockRejectedValue(notStarted()),
          opening: vi.fn().mockResolvedValue({ year: 2026, country: 'BG' }),
        }),
      }),
    );
    await dom.findByTestId('q-intro');
    expect(h1s()).toBe(1);
    expect(dom.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(0);
    intro.unmount();
    const locked = renderDom(
      createElement(QuestionnaireReviewScreen, {
        api: fakeApi({
          review: vi.fn().mockResolvedValue(review({ locked: true, lockReason: 'filed' })),
        }),
      }),
    );
    await dom.findByTestId('q-locked');
    expect(h1s()).toBe(1);
    expect(dom.getByTestId('q-locked').getAttribute('role')).toBe('alert');
    locked.unmount();
  });

  it('every control has a name: the Change links say which answer they change', async () => {
    renderDom(
      createElement(QuestionnaireReviewScreen, {
        api: fakeApi({ review: vi.fn().mockResolvedValue(review()) }),
      }),
    );
    await dom.findByTestId('q-review');
    expect(dom.getByTestId('q-change-S2').getAttribute('aria-label')).toContain(
      'Живеете ли в България?',
    );
  });
});
