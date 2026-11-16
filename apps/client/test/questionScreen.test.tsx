import { afterEach, describe, expect, it } from 'vitest';
import { QuestionScreen } from '../src/features/questionnaire/components/QuestionScreen';
import { SectionDoneScreen } from '../src/features/questionnaire/components/SectionDoneScreen';
import { setFlagOverride } from '../src/features/flags/useFlag';
import type { Question, Step } from '../src/interview/types';
import { count, html } from './render';

const noop = () => undefined;

const single: Question = {
  key: 'S2',
  block: 'situation',
  type: 'SINGLE',
  text: { bg: 'Живеете ли в България?', en: 'Do you live in Bulgaria?' },
  help: { bg: 'Така разбираме резидентството.', en: 'This tells us residency.' },
  options: [
    { value: 'yes', label: { bg: 'Да', en: 'Yes' } },
    { value: 'no', label: { bg: 'Не', en: 'No' } },
  ],
};

const multi: Question = {
  ...single,
  key: 'S1',
  type: 'MULTI',
  guide: { bg: 'Ще вървим стъпка по стъпка.', en: 'Step by step.' },
};

function step(over: Partial<Step> = {}): Step {
  return {
    schemaVersion: 1,
    question: single,
    done: false,
    previous: 'S1',
    progress: { answered: 1, total: 5 },
    blocks: [
      {
        key: 'situation',
        title: { bg: 'Ситуация', en: 'Situation' },
        state: 'current',
        guide: { bg: 'Първо няколко въпроса.', en: 'A few questions.' },
      },
      { key: 'rent', title: { bg: 'Наем', en: 'Rent' }, state: 'todo' },
    ],
    ...over,
  };
}

function screen(s: Step, q: Question = single) {
  return html(
    <QuestionScreen
      step={s}
      question={q}
      currency="EUR"
      stored={null}
      busy={false}
      onSubmit={noop}
      onGoBack={noop}
      onHome={noop}
    />,
  );
}

afterEach(() => setFlagOverride('questionnaire.guide', undefined));

describe('question screen anatomy', () => {
  it('shows the parts in the designed order', () => {
    const out = screen(step());
    const at = (needle: string) => out.indexOf(needle);
    const order = [
      'data-testid="reassurance-strip"',
      'role="progressbar"',
      'data-testid="stage-name"',
      'data-testid="back"',
      'data-testid="guide-avatar"',
      'data-testid="question-text"',
      'data-testid="help-link"',
      'data-testid="option-yes"',
    ].map(at);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('the strip has the security note on the left and Help on the right', () => {
    const out = screen(step());
    expect(out).toContain('🔒 Данните ви са криптирани');
    expect(out.indexOf('🔒 Данните ви са криптирани')).toBeLessThan(out.indexOf('Помощ'));
    expect(out).toContain('data-testid="help-top"');
  });

  it('the stage line reads name, position and total', () => {
    expect(screen(step())).toContain('Ситуация · 1 от 2');
  });

  it('the progress bar keeps its accessible name and the small avatar sits beside it', () => {
    const out = screen(step());
    expect(out).toContain('aria-label="Отговорени въпроси: 1 от 5"');
    expect(count(out, 'width="28"')).toBe(1);
    expect(count(out, 'width="56"')).toBe(1);
  });

  it('the question is the only level-1 heading and tiles keep their names', () => {
    const out = screen(step());
    expect(count(out, '<h1')).toBe(1);
    expect(out).toContain('Живеете ли в България?');
    expect(out).toContain('aria-label="Да, 1 от 2"');
    expect(out).toContain('role="button"');
  });

  it('a multi-choice question has checkbox tiles and a Continue button', () => {
    const out = screen(step({ progress: { answered: 1, total: 5 } }), multi);
    expect(out).toContain('role="checkbox"');
    expect(out).toContain('data-testid="continue"');
  });

  it('a single-choice question has no Continue button', () => {
    expect(screen(step())).not.toContain('data-testid="continue"');
  });

  it('Back is hidden on the first question', () => {
    expect(screen(step({ previous: null }))).not.toContain('data-testid="back"');
    expect(screen(step())).toContain('data-testid="back"');
  });

  it('the Back link is named Назад for assistive technology', () => {
    expect(screen(step())).toContain('aria-label="Назад"');
  });

  it('shows the question guide line when there is one, else the block intro on a block start', () => {
    expect(screen(step({ blockStart: false }), multi)).toContain('Ще вървим стъпка по стъпка.');
    const intro = screen(step({ blockStart: true }));
    expect(intro).toContain('Първо няколко въпроса.');
    expect(screen(step({ blockStart: false }))).not.toContain('data-testid="guide-line"');
  });

  it('with the guide flag off there is no avatar, guide line or greeting', () => {
    setFlagOverride('questionnaire.guide', false);
    const out = screen(
      step({ blockStart: true, previous: null, progress: { answered: 0, total: 5 } }),
    );
    expect(out).not.toContain('guide-avatar');
    expect(out).not.toContain('guide-line');
    expect(out).not.toContain('greeting');
    expect(count(out, 'width="28"')).toBe(0);
    expect(out).toContain('data-testid="question-text"');
  });
});

describe('greeting on a new return', () => {
  const fresh = step({ previous: null, progress: { answered: 0, total: 5 }, blockStart: true });

  it('greets by name with the big avatar and puts the first question below it', () => {
    const out = screen(fresh, multi);
    expect(out).toContain('Здравейте, аз съм Мара.');
    expect(count(out, 'width="96"')).toBe(1);
    expect(out.indexOf('Здравейте, аз съм Мара.')).toBeLessThan(
      out.indexOf('data-testid="question-text"'),
    );
    expect(out.indexOf('data-testid="question-text"')).toBeLessThan(
      out.indexOf('data-testid="option-yes"'),
    );
  });

  it('the greeting is not a second level-1 heading, and the 56 avatar is not repeated', () => {
    const out = screen(fresh, multi);
    expect(count(out, '<h1')).toBe(1);
    expect(count(out, '<h2')).toBe(1);
    expect(count(out, 'width="56"')).toBe(0);
  });

  it("uses the first question's guide as its short line, else a default line", () => {
    expect(screen(fresh, multi)).toContain('Ще вървим стъпка по стъпка.');
    const plain = screen(step({ previous: null, progress: { answered: 0, total: 5 } }), single);
    expect(plain).toContain('Ще минем заедно през декларацията, стъпка по стъпка.');
  });

  it('is not shown once something is answered', () => {
    expect(screen(step({ previous: null, progress: { answered: 2, total: 5 } }))).not.toContain(
      'greeting',
    );
  });
});

describe('section done screen', () => {
  it('uses the guide: the big avatar and her closing line', () => {
    const out = html(
      <SectionDoneScreen step={step({ question: null, done: true })} onContinue={noop} />,
    );
    expect(out).toContain('Готово с този раздел');
    expect(out).toContain('Това бяха всички въпроси');
    expect(count(out, 'width="96"')).toBe(1);
    expect(out).toContain('role="progressbar"');
  });

  it('shows no guide with the flag off', () => {
    setFlagOverride('questionnaire.guide', false);
    const out = html(
      <SectionDoneScreen step={step({ question: null, done: true })} onContinue={noop} />,
    );
    expect(out).not.toContain('Това бяха всички въпроси');
    expect(out).toContain('Готово с този раздел');
  });
});
