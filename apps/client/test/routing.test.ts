import { afterEach, describe, expect, it } from 'vitest';
import { FLAG_DEFINITIONS, flagValue, setFlagOverride } from '../src/features/flags/useFlag';
import {
  DONE_KEY,
  atFor,
  displayedKey,
  interviewPath,
  isValidRouteKey,
  pathOf,
  redirectFor,
} from '../src/features/questionnaire/model/routing';
import {
  guideLineFor,
  isNewReturn,
  stageLine,
  stageOf,
} from '../src/features/questionnaire/model/stage';
import {
  forgetCase,
  putHandoff,
  rememberCase,
  rememberedCase,
  takeHandoff,
} from '../src/features/questionnaire/model/stepMemory';
import type { InterviewResponse, Question, Step } from '../src/interview/types';

const q = (key: string, block = 'situation', extra: Partial<Question> = {}): Question => ({
  key,
  block,
  type: 'SINGLE',
  text: { bg: 'в', en: 'q' },
  ...extra,
});

const stepAt = (question: Question | null, extra: Partial<Step> = {}): Step => ({
  schemaVersion: 1,
  question,
  done: question === null,
  progress: { answered: 0, total: 3 },
  blocks: [],
  ...extra,
});

describe('one address per question', () => {
  it('builds /interview/<key> and encodes odd characters', () => {
    expect(interviewPath('S2')).toBe('/interview/S2');
    expect(interviewPath('a b')).toBe('/interview/a%20b');
  });

  it('knows which key a step shows: its question, or done', () => {
    expect(displayedKey(stepAt(q('E1')))).toBe('E1');
    expect(displayedKey(stepAt(null))).toBe(DONE_KEY);
    expect(pathOf(stepAt(null))).toBe('/interview/done');
  });

  it('stays when the server shows the asked question', () => {
    expect(redirectFor(stepAt(q('S2')), 'S2')).toBeNull();
    expect(redirectFor(stepAt(null), DONE_KEY)).toBeNull();
  });

  it('redirects to the current question when the key is not reachable', () => {
    // the server ignored `at` and answered with the current question
    expect(redirectFor(stepAt(q('S1')), 'L10')).toBe('/interview/S1');
    expect(redirectFor(stepAt(q('S1')), 'nonsense')).toBe('/interview/S1');
  });

  it('redirects /interview (no key) and /interview/done with questions left to the current one', () => {
    expect(redirectFor(stepAt(q('S4')), undefined)).toBe('/interview/S4');
    expect(redirectFor(stepAt(q('S4')), DONE_KEY)).toBe('/interview/S4');
  });

  it('redirects a question address to done once nothing is left', () => {
    expect(redirectFor(stepAt(null), 'S2')).toBe('/interview/done');
    expect(redirectFor(stepAt(null), undefined)).toBe('/interview/done');
  });

  it('asks the server only with plausible keys, never for done', () => {
    expect(atFor('S2')).toBe('S2');
    expect(atFor(DONE_KEY)).toBeUndefined();
    expect(atFor(undefined)).toBeUndefined();
    expect(atFor('../x y')).toBeUndefined();
    expect(atFor('')).toBeUndefined();
    expect(isValidRouteKey('E1')).toBe(true);
    expect(isValidRouteKey('E-1')).toBe(false);
  });
});

describe('stage and guide helpers', () => {
  const blocks: Step['blocks'] = [
    {
      key: 'situation',
      title: { bg: 'Ситуация', en: 'Situation' },
      state: 'done',
      guide: { bg: 'Старт', en: 'Start' },
    },
    {
      key: 'rent',
      title: { bg: 'Наем', en: 'Rent' },
      state: 'current',
      guide: { bg: 'Наемите', en: 'Rents' },
    },
    { key: 'sales', title: { bg: 'Продажби', en: 'Sales' }, state: 'todo' },
  ];

  it('numbers the stage among the stages that apply', () => {
    const s = stageOf({ blocks }, q('R1', 'rent'), 'bg');
    expect(s).toEqual({ title: 'Наем', index: 2, total: 3 });
    expect(stageLine(s!, 'от')).toBe('Наем · 2 от 3');
    expect(stageLine(stageOf({ blocks }, q('R1', 'rent'), 'en')!, 'of')).toBe('Rent · 2 of 3');
  });

  it('falls back to the current stage, and to nothing without stages', () => {
    expect(stageOf({ blocks }, q('X', 'unknown'), 'bg')?.title).toBe('Наем');
    expect(stageOf({ blocks: [] }, q('X'), 'bg')).toBeUndefined();
  });

  it('a new return is nothing answered on the first question', () => {
    expect(isNewReturn({ progress: { answered: 0, total: 3 }, previous: null })).toBe(true);
    expect(isNewReturn({ progress: { answered: 0, total: 3 } })).toBe(true);
    expect(isNewReturn({ progress: { answered: 1, total: 3 }, previous: null })).toBe(false);
    expect(isNewReturn({ progress: { answered: 0, total: 3 }, previous: 'S1' })).toBe(false);
  });

  it('the question guide wins; the block intro shows only on a block start; empty is absent', () => {
    const own = q('R1', 'rent', { guide: { bg: 'Моята', en: 'Mine' } });
    expect(guideLineFor({ blocks, blockStart: true }, own, 'bg')).toBe('Моята');
    expect(guideLineFor({ blocks, blockStart: true }, own, 'en')).toBe('Mine');
    expect(guideLineFor({ blocks, blockStart: true }, q('R1', 'rent'), 'bg')).toBe('Наемите');
    expect(guideLineFor({ blocks, blockStart: false }, q('R1', 'rent'), 'bg')).toBe('');
    expect(guideLineFor({ blocks, blockStart: true }, q('S1', 'sales'), 'bg')).toBe('');
    expect(guideLineFor({ blocks, blockStart: undefined }, q('R1', 'rent'), 'bg')).toBe('');
  });
});

function res(question: Question | null): InterviewResponse {
  return {
    case: { id: 'c', taxYear: 2026, currency: 'EUR', status: 'in_progress', version: 1 },
    step: stepAt(question),
    currentValue: null,
    answers: {},
  };
}

describe('hand-off between addresses', () => {
  afterEach(() => forgetCase());

  it('is given to the matching address once and then gone', () => {
    putHandoff(res(q('S2')));
    expect(takeHandoff('S2')?.step.question?.key).toBe('S2');
    expect(takeHandoff('S2')).toBeUndefined();
  });

  it('is dropped when the next address is a different one', () => {
    putHandoff(res(q('S2')));
    expect(takeHandoff('E1')).toBeUndefined();
    expect(takeHandoff('S2')).toBeUndefined();
  });

  it('serves the done address', () => {
    putHandoff(res(null));
    expect(takeHandoff(DONE_KEY)).toBeDefined();
  });

  it('remembers the case per user and forgets it', () => {
    rememberCase('u1', 'c1');
    expect(rememberedCase('u1')).toBe('c1');
    expect(rememberedCase('u2')).toBeUndefined();
    forgetCase();
    expect(rememberedCase('u1')).toBeUndefined();
  });
});

describe('feature flags', () => {
  afterEach(() => setFlagOverride('questionnaire.guide', undefined));

  it('questionnaire.guide is on by default and can be switched off', () => {
    expect(flagValue('questionnaire.guide')).toBe(true);
    setFlagOverride('questionnaire.guide', false);
    expect(flagValue('questionnaire.guide')).toBe(false);
  });

  it('every flag has an owner, a description and a removal date still in the future', () => {
    for (const [key, def] of Object.entries(FLAG_DEFINITIONS)) {
      expect(key).toMatch(/^[a-z]+\.[a-z_]+$/);
      expect(def.owner).not.toBe('');
      expect(def.description).not.toBe('');
      // test-quality: allow-clock the check is about the real calendar: a flag past its removal date must fail the build today
      expect(def.removeBy >= new Date().toISOString().slice(0, 10), `${key} is past removal`).toBe(
        true,
      );
    }
  });
});
