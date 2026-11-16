import { afterEach, describe, expect, it } from 'vitest';
import { Api } from '../src/api/client';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { BlockPageScreen } from '../src/features/questionnaire/components/BlockPageScreen';
import { QuestionScreen } from '../src/features/questionnaire/components/QuestionScreen';
import {
  focusTarget,
  hasPreviousBlock,
  hasValue,
  isDesktopWidth,
  isPageComplete,
  newKeys,
  unansweredKeys,
  usesBlockPage,
} from '../src/features/questionnaire/model/blockPage';
import { QuestionRenderer } from '../src/interview/QuestionRenderer';
import { isReadyToSave, serializeInput } from '../src/interview/logic';
import type { BlockPage, Question, Step } from '../src/interview/types';
import { count, html } from './render';

const noop = () => undefined;

const yesNo = [
  { value: 'yes', label: { bg: 'Да', en: 'Yes' } },
  { value: 'no', label: { bg: 'Не', en: 'No' } },
];

const q = (key: string, extra: Partial<Question> = {}): Question => ({
  key,
  block: 'rent',
  type: 'SINGLE',
  text: { bg: `Въпрос ${key}?`, en: `Question ${key}?` },
  options: yesNo,
  ...extra,
});

const R1 = q('R1', { type: 'MONEY', options: [] as never });
const R2 = q('R2');
const R3 = q('R3', { type: 'MULTI' });

function pageOf(questions: Question[], values: BlockPage['values'] = {}): BlockPage {
  return { block: 'rent', questions, values };
}

function stepOf(page: BlockPage, over: Partial<Step> = {}): Step {
  return {
    schemaVersion: 1,
    question: page.questions[0] ?? null,
    done: false,
    previous: 'S2',
    progress: { answered: 3, total: 9 },
    blocks: [
      { key: 'situation', title: { bg: 'Ситуация', en: 'Situation' }, state: 'done' },
      {
        key: 'rent',
        title: { bg: 'Наем', en: 'Rent' },
        state: 'current',
        guide: { bg: 'Сега наемите.', en: 'Now rent.' },
      },
    ],
    page,
    ...over,
  };
}

function screen(page: BlockPage, over: Partial<Step> = {}, errors: Record<string, string> = {}) {
  return html(
    <BlockPageScreen
      step={stepOf(page, over)}
      page={page}
      currency="EUR"
      busyKeys={[]}
      errors={errors}
      navigating={false}
      onAnswer={noop}
      onNext={noop}
      onBack={noop}
      onHome={noop}
    />,
  );
}

/** The opening tag of the Next button. */
function nextButton(out: string): string {
  return /<button[^>]*data-testid="next"[^>]*>/.exec(out)?.[0] ?? '';
}

afterEach(() => setFlagOverride('questionnaire.desktop_block_page', undefined));

describe('desktop block page', () => {
  it('renders the block title and every question of the page, stacked, in page order', () => {
    const out = screen(pageOf([R1, R2, R3], { R1: '100.00' }));
    expect(out).toContain('data-testid="block-title"');
    expect(out).toContain('Наем');
    const at = ['R1', 'R2', 'R3'].map((k) => out.indexOf(`data-testid="question-${k}"`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    ['R1', 'R2', 'R3'].forEach((k) => expect(out).toContain(`Въпрос ${k}?`));
    // one primary button, and the phone's own Continue never appears
    expect(count(out, 'data-testid="next"')).toBe(1);
    expect(out).not.toContain('data-testid="continue"');
  });

  it('uses the renderer of the phone for each type', () => {
    const out = screen(pageOf([R1, R2, R3]));
    expect(out).toContain('data-testid="field-money"');
    expect(out).toContain('data-testid="option-yes"');
    // a multi-choice has its own confirm button on the page
    expect(out).toContain('data-testid="confirm"');
  });

  it('shows each question as a labelled group with a level-2 heading, under one level-1 heading', () => {
    const out = screen(pageOf([R1, R2]));
    expect(count(out, 'role="group"')).toBeGreaterThanOrEqual(2);
    expect(out).toContain('aria-label="Въпрос R1?"');
    expect(out).toContain('aria-label="Въпрос R2?"');
    expect(count(out, 'aria-level="2"')).toBe(2);
    expect(count(out, 'aria-level="1"')).toBeLessThanOrEqual(1);
  });

  it('shows a follow-up on the page once the page that holds it arrives', () => {
    const before = screen(pageOf([R1, R2], { R1: '1.00', R2: 'no' }));
    expect(before).not.toContain('data-testid="question-R3"');
    const after = screen(pageOf([R1, R2, R3], { R1: '1.00', R2: 'yes' }));
    expect(after).toContain('data-testid="question-R3"');
    expect(after).toContain('Въпрос R3?');
  });

  it('keeps Next disabled with a visually hidden reason until every question has a value', () => {
    const incomplete = screen(pageOf([R1, R2], { R1: '1.00' }));
    expect(nextButton(incomplete)).toContain('disabled=""');
    expect(incomplete).toContain('data-testid="next-reason"');
    expect(incomplete).toContain('Бутонът е неактивен');
    expect(incomplete).toContain('aria-describedby="block-next-reason"');
    expect(incomplete).toContain('Напред');
    const complete = screen(pageOf([R1, R2], { R1: '1.00', R2: 'yes' }));
    expect(nextButton(complete)).not.toContain('disabled');
    expect(complete).not.toContain('data-testid="next-reason"');
  });

  it('shows the error under the field that caused it', () => {
    const out = screen(pageOf([R1, R2]), {}, { R1: 'too_large' });
    expect(count(out, 'data-testid="field-error"')).toBe(1);
    expect(out.indexOf('data-testid="field-error"')).toBeGreaterThan(out.indexOf('field-money'));
    expect(out.indexOf('data-testid="field-error"')).toBeLessThan(
      out.indexOf('data-testid="question-R2"'),
    );
  });

  it('has Back from the second block on and none on the first', () => {
    expect(screen(pageOf([R2]))).toContain('data-testid="back"');
    const first = stepOf(pageOf([R2]), {
      blocks: [{ key: 'rent', title: { bg: 'Наем', en: 'Rent' }, state: 'current' }],
    });
    expect(hasPreviousBlock(first, first.page!)).toBe(false);
    expect(
      screen(pageOf([R2]), {
        blocks: [{ key: 'rent', title: { bg: 'Наем', en: 'Rent' }, state: 'current' }],
      }),
    ).not.toContain('data-testid="back"');
  });
});

describe('phones and tablets keep one question per screen', () => {
  it('uses the block page from 1024 wide, with the flag on only', () => {
    expect(isDesktopWidth(1023)).toBe(false);
    expect(isDesktopWidth(1024)).toBe(true);
    expect(usesBlockPage(1280, true)).toBe(true);
    expect(usesBlockPage(1280, false)).toBe(false);
    expect(usesBlockPage(768, true)).toBe(false);
    expect(usesBlockPage(375, true)).toBe(false);
  });

  it('the desktop block page flag is on by default and can be switched off', async () => {
    const { flagValue } = await import('../src/features/flags/useFlag');
    expect(flagValue('questionnaire.desktop_block_page')).toBe(true);
    setFlagOverride('questionnaire.desktop_block_page', false);
    expect(flagValue('questionnaire.desktop_block_page')).toBe(false);
  });

  it('the question screen is unchanged: one question, its own Continue, no page', () => {
    const multi = q('S1', { type: 'MULTI' });
    const out = html(
      <QuestionScreen
        step={stepOf(pageOf([multi]))}
        question={multi}
        currency="EUR"
        stored={null}
        busy={false}
        onSubmit={noop}
        onGoBack={noop}
        onHome={noop}
      />,
    );
    expect(out).toContain('data-testid="continue"');
    expect(out).not.toContain('data-testid="block-page"');
    expect(out).not.toContain('data-testid="next"');
  });

  it('the renderer without inline keeps the Continue button', () => {
    const out = html(
      <QuestionRenderer
        question={R1}
        currency="EUR"
        stored={null}
        busy={false}
        header={null}
        onSubmit={noop}
      />,
    );
    expect(out).toContain('data-testid="continue"');
    const inline = html(
      <QuestionRenderer
        inline
        question={R1}
        currency="EUR"
        stored={null}
        busy={false}
        header={null}
        onSubmit={noop}
      />,
    );
    expect(inline).not.toContain('data-testid="continue"');
  });
});

describe('block page model', () => {
  it('knows which questions still lack a value', () => {
    const page = pageOf([R1, R2, R3], { R1: '5.00', R3: [] });
    expect(unansweredKeys(page)).toEqual(['R2', 'R3']);
    expect(isPageComplete(page)).toBe(false);
    expect(isPageComplete(pageOf([R1, R2], { R1: '5.00', R2: 'no' }))).toBe(true);
    expect(isPageComplete(pageOf([]))).toBe(false);
    expect(hasValue('')).toBe(false);
    expect(hasValue(0)).toBe(true);
    expect(hasValue(['a'])).toBe(true);
  });

  it('focus moves to the first unanswered question only when a follow-up appeared', () => {
    const page = pageOf([R1, R2, R3], { R1: '5.00', R2: 'yes' });
    expect(newKeys(['R1', 'R2'], page)).toEqual(['R3']);
    expect(focusTarget(['R1', 'R2'], page)).toBe('R3');
    // same questions, or the first render of a block: focus stays
    expect(focusTarget(['R1', 'R2', 'R3'], page)).toBeUndefined();
    expect(focusTarget(null, page)).toBeUndefined();
    // a question that went away is not a new follow-up
    expect(focusTarget(['R1', 'R2', 'R3', 'R4'], page)).toBeUndefined();
  });

  it('saves on blur only when something changed and a date is complete', () => {
    expect(isReadyToSave('')).toBe(false);
    expect(isReadyToSave('12')).toBe(true);
    expect(isReadyToSave({ day: '1', month: '', year: '' })).toBe(false);
    expect(isReadyToSave({ day: '1', month: '2', year: '2020' })).toBe(true);
    expect(serializeInput(' 12 ')).toBe(serializeInput('12'));
    expect(serializeInput('12')).not.toBe(serializeInput('13'));
  });
});

describe('Api block view', () => {
  it('asks for view=block on the interview and on an answer, and not otherwise', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(url);
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    const api = new Api({ baseUrl: 'http://bff.test', fetchImpl });
    await api.interview('c1', undefined, 'block');
    await api.interview('c1', 'R1', 'block');
    await api.putAnswer('c1', 'R1', '5.00', 3, 'block');
    await api.putAnswer('c1', 'R1', '5.00', 3);
    expect(urls).toEqual([
      'http://bff.test/api/v1/cases/c1/interview?view=block',
      'http://bff.test/api/v1/cases/c1/interview?at=R1&view=block',
      'http://bff.test/api/v1/cases/c1/answers/R1?view=block',
      'http://bff.test/api/v1/cases/c1/answers/R1',
    ]);
  });
});
