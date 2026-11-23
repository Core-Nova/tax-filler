import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { setFlagOverride } from '../src/features/flags/useFlag';
import {
  OutcomeScreen,
  changeTarget,
} from '../src/features/questionnaire/components/OutcomeScreen';
import type { Outcome } from '../src/interview/types';
import { html } from './render';

const noop = () => undefined;

const outcome: Outcome = {
  key: 'no_return_student',
  needsReturn: false,
  reason: 'noReturn',
  title: { bg: 'Не е нужна декларация', en: 'You do not need to file a return' },
  text: { bg: 'Текст от данните.', en: 'Text from the data.' },
};
const withReason = (reason: string | undefined, over: Partial<Outcome> = {}): Outcome => {
  const copy: Outcome = { ...outcome, ...over };
  if (reason === undefined) delete copy.reason;
  else copy.reason = reason;
  return copy;
};

const step = { previous: 'S7', outcomeQuestion: 'S5' };

function screen(o: Outcome, s: { previous: string | null; outcomeQuestion?: string } = step) {
  return html(<OutcomeScreen step={s} outcome={o} onChangeAnswer={noop} onHome={noop} />);
}

afterEach(() => setFlagOverride('accountant.network', undefined));

describe('stop screens by reason', () => {
  it('noReturn: draws the server title and text, and what to keep', () => {
    const out = screen(outcome);
    expect(out).toContain('data-testid="stop-noReturn"');
    expect(out).toContain('Не е нужна декларация');
    expect(out).toContain('Текст от данните.');
    expect(out).toContain('data-testid="outcome-title"');
    expect(out).toContain('Какво да запазиш');
    expect(out).toContain('data-testid="outcome-keep"');
  });

  it('notCovered: says what is not covered; the notify option is absent until it can be wired', () => {
    const out = screen(withReason('notCovered', { needsReturn: true }));
    expect(out).toContain('data-testid="stop-notCovered"');
    expect(out).toContain('Това още не можем да подготвим');
    expect(out).toContain('Текст от данните.');
    expect(out).not.toContain('outcome-notify');
    const wired = html(
      <OutcomeScreen
        step={step}
        outcome={withReason('notCovered')}
        onChangeAnswer={noop}
        onHome={noop}
        onNotifyMe={noop}
      />,
    );
    expect(wired).toContain('data-testid="outcome-notify"');
    expect(wired).toContain('Кажи ми, когато стане');
  });

  it('handoff with the accountant flag off: contact text, no accountant button', () => {
    const out = screen(withReason('handoff', { needsReturn: true }));
    expect(out).toContain('data-testid="stop-handoff"');
    expect(out).toContain('data-testid="outcome-contact"');
    expect(out).not.toContain('outcome-accountant');
    // Home stays the primary action
    expect(out).toContain('data-testid="outcome-home"');
  });

  it('handoff with the flag on and an entry point: the accountant button replaces the contact text', () => {
    setFlagOverride('accountant.network', true);
    const wired = html(
      <OutcomeScreen
        step={step}
        outcome={withReason('handoff', { needsReturn: true })}
        onChangeAnswer={noop}
        onHome={noop}
        onFindAccountant={noop}
      />,
    );
    expect(wired).toContain('data-testid="outcome-accountant"');
    expect(wired).toContain('Намери счетоводител');
    expect(wired).not.toContain('outcome-contact');
    expect(wired).toContain('data-testid="outcome-home"');
    // flag on but no entry point wired: still contact text only
    expect(screen(withReason('handoff', { needsReturn: true }))).toContain('outcome-contact');
  });

  it('an unknown or missing reason draws the generic screen with the server text', () => {
    for (const reason of ['somethingNew', '', undefined]) {
      const out = screen(withReason(reason));
      expect(out).toContain('data-testid="stop-generic"');
      expect(out).toContain('Не е нужна декларация');
      expect(out).toContain('Текст от данните.');
      expect(out).not.toContain('stop-noReturn');
    }
  });

  it('shows the not-legal-advice line only when the outcome is marked verify', () => {
    expect(screen(outcome)).not.toContain('outcome-verify');
    const verify = screen({ ...outcome, verify: true });
    expect(verify).toContain('data-testid="outcome-verify"');
    expect(verify).toContain('Това не е правна консултация');
  });

  it('has Home always, and Change my answer only when there is a question to go to', () => {
    const withPrev = screen(outcome);
    expect(withPrev).toContain('data-testid="outcome-home"');
    expect(withPrev).toContain('Начало');
    expect(withPrev).toContain('data-testid="outcome-change"');
    expect(withPrev).toContain('Промени отговора си');
    const without = screen(outcome, { previous: null });
    expect(without).toContain('data-testid="outcome-home"');
    expect(without).not.toContain('outcome-change');
  });

  it('every screen is reachable by keyboard and screen reader: real buttons, a heading', () => {
    for (const reason of ['noReturn', 'notCovered', 'handoff', 'other']) {
      const out = screen(withReason(reason));
      expect(out).toMatch(
        /data-testid="outcome-change"[^>]*role="button"|role="button"[^>]*data-testid="outcome-change"/,
      );
      expect(out).toContain('role="heading"');
    }
  });
});

/** Calls the handler the screen would give its button; OutcomeScreen has no hooks of its own. */
function pressChange(s: Parameters<typeof OutcomeScreen>[0]['step'], o: Outcome): string[] {
  const opened: string[] = [];
  const el = OutcomeScreen({
    step: s,
    outcome: o,
    onChangeAnswer: (k) => opened.push(k),
    onHome: noop,
  }) as ReactElement<{ onChangeAnswer?: () => void }>;
  el.props.onChangeAnswer?.();
  return opened;
}

describe('Change my answer', () => {
  it('opens the deciding question, not just the one before', () => {
    for (const reason of ['noReturn', 'notCovered', 'handoff', 'other']) {
      expect(pressChange(step, withReason(reason))).toEqual(['S5']);
    }
  });

  it('falls back to the previous question when the server named no deciding one', () => {
    expect(pressChange({ previous: 'S7' }, outcome)).toEqual(['S7']);
    expect(changeTarget({ previous: 'S7' })).toBe('S7');
    expect(changeTarget({ previous: null })).toBeUndefined();
    expect(changeTarget({ previous: 'S7', outcomeQuestion: 'S6' })).toBe('S6');
  });

  it('does nothing when there is nowhere to go', () => {
    expect(pressChange({ previous: null }, outcome)).toEqual([]);
  });
});
