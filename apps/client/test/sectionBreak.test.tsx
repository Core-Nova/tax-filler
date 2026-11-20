import { describe, expect, it } from 'vitest';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { EstimateBanner } from '../src/features/questionnaire/components/EstimateBanner';
import { ReliefsFound } from '../src/features/questionnaire/components/ReliefsFound';
import { SectionBreakScreen } from '../src/features/questionnaire/components/SectionBreakScreen';
import type { Peek } from '../src/features/questionnaire/hooks/useReviewPeek';
import { provisionalAmount, reliefsCard } from '../src/features/questionnaire/model/reliefs';
import { finishedBlock, showsSectionBreak } from '../src/features/questionnaire/model/sections';
import { homeMessages } from '../src/i18n/homeMessages';
import type { Block, Question, Step } from '../src/interview/types';
import { reviewOf } from './finishFixtures';
import { html } from './render';

const noop = () => undefined;
const text = (s: string) => ({ bg: s, en: s });

const blocks: Block[] = [
  { key: 'situation', title: { bg: 'Ситуация', en: 'Situation' }, state: 'done' },
  { key: 'rent', title: { bg: 'Наем', en: 'Rent' }, state: 'current' },
];
const q = (key: string, block: string): Question => ({
  key,
  block,
  type: 'SINGLE',
  text: text('Q'),
});

function step(over: Partial<Step> = {}): Step {
  return {
    schemaVersion: 1,
    question: q('R1', 'rent'),
    done: false,
    blockStart: true,
    progress: { answered: 3, total: 9 },
    blocks,
    ...over,
  };
}

const incomeCard = { id: 'income.RENT', title: text('Наем'), lines: [] };
const reliefs = {
  id: 'reliefs',
  title: text('Облекчения'),
  lines: [
    { code: 'relief.children', label: { bg: 'Деца', en: 'Children' }, value: '1000.00' },
    { code: 'relief.dms', label: { bg: 'Здравна', en: 'Health' }, value: '250.50' },
  ],
};

const seenNone = () => false;

describe('section break rules', () => {
  it('shows on the first question of a block after a finished one', () => {
    expect(showsSectionBreak(step(), q('R1', 'rent'), seenNone)).toBe(true);
    expect(finishedBlock(step(), q('R1', 'rent'))?.key).toBe('situation');
  });

  it('does not show again, on the first block, with nothing answered or mid-block', () => {
    expect(showsSectionBreak(step(), q('R1', 'rent'), () => true)).toBe(false);
    expect(showsSectionBreak(step(), q('S1', 'situation'), seenNone)).toBe(false);
    const none = step({ progress: { answered: 0, total: 9 } });
    expect(showsSectionBreak(none, q('R1', 'rent'), seenNone)).toBe(false);
    expect(showsSectionBreak(step({ blockStart: false }), q('R1', 'rent'), seenNone)).toBe(false);
  });

  it('does not show on a question that already has an answer (going Back into a block)', () => {
    expect(showsSectionBreak(step(), q('R1', 'rent'), seenNone, true)).toBe(false);
    expect(showsSectionBreak(step(), q('R1', 'rent'), seenNone, false)).toBe(true);
  });
});

describe('review parts', () => {
  it('finds the reliefs card only when it has lines', () => {
    expect(reliefsCard(reviewOf({ cards: [reliefs] }))).toBe(reliefs);
    expect(reliefsCard(reviewOf({ cards: [{ ...reliefs, lines: [] }] }))).toBeUndefined();
    expect(reliefsCard(reviewOf())).toBeUndefined();
  });

  it('gives a provisional amount only once an income card exists', () => {
    expect(provisionalAmount(reviewOf())).toBeNull();
    expect(provisionalAmount(reviewOf({ cards: [incomeCard] }))).toEqual({
      kind: 'refund',
      amount: '412.50',
    });
  });
});

describe('ReliefsFound and EstimateBanner', () => {
  it('lists each relief with its label and amount in the case currency', () => {
    const out = html(<ReliefsFound card={reliefs} currency="EUR" />);
    expect(out).toContain('Облекченията, които намерихме');
    expect(out).toContain('data-testid="relief-relief.children"');
    expect(out).toContain('Деца');
    expect(out).toMatch(/1\s000,00\s€/);
    expect(out).toMatch(/250,50\s€/);
  });

  it('says when none were found', () => {
    const out = html(<ReliefsFound card={undefined} currency="EUR" />);
    expect(out).toContain('data-testid="reliefs-none"');
    expect(out).not.toContain('relief-');
  });

  it('shows the provisional amount in words, with the note', () => {
    const estimate = { kind: 'refund', amount: '412.50' } as const;
    const out = html(<EstimateBanner estimate={estimate} currency="EUR" />);
    expect(out).toContain('Предварителна сума');
    expect(out).toMatch(/412,50\s€/);
    expect(out).toContain('Това е ориентир');
  });

  it('shows no amount for zero', () => {
    const estimate = { kind: 'zero', amount: '0.00' } as const;
    const out = html(<EstimateBanner estimate={estimate} currency="EUR" />);
    expect(out).not.toContain('estimate-amount');
    expect(out).toContain('estimate-words');
  });
});

function screenFor(peek: Peek) {
  setFlagOverride('questionnaire.guide', true);
  return html(
    <SectionBreakScreen
      finished={blocks[0]!}
      next={blocks[1]}
      peek={peek}
      currency="EUR"
      onContinue={noop}
    />,
  );
}
const ready = (cards: (typeof reliefs)[]): Peek => ({
  status: 'ready',
  review: reviewOf({ cards: [incomeCard, ...cards] }),
});

describe('SectionBreakScreen', () => {
  it('names the finished and the next block with the banner and reliefs', () => {
    const out = screenFor(ready([reliefs]));
    expect(out).toContain('Готово с „Ситуация“');
    expect(out).toContain('Следва: Наем.');
    expect(out).toContain('data-testid="estimate-banner"');
    expect(out).toContain('data-testid="relief-relief.dms"');
    expect(out).toContain('data-testid="break-continue"');
    expect(out).toContain('width="96"');
  });

  it('shows the banner without a reliefs part when there are none', () => {
    const out = screenFor(ready([]));
    expect(out).toContain('estimate-banner');
    expect(out).not.toContain('reliefs-title');
  });

  it('keeps Continue when the review failed, and waits quietly while loading', () => {
    const failed = screenFor({ status: 'failed' });
    expect(failed).toContain('break-failed');
    expect(failed).toContain('break-continue');
    const loading = screenFor({ status: 'loading' });
    expect(loading).not.toContain('break-failed');
    expect(loading).not.toContain('estimate-banner');
  });

  it('has the same copy keys in Bulgarian and English', () => {
    expect(Object.keys(homeMessages.en).sort()).toEqual(Object.keys(homeMessages.bg).sort());
  });
});
