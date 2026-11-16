import { describe, expect, it } from 'vitest';
import { OutcomeScreen } from '../src/features/questionnaire/components/OutcomeScreen';
import { backTarget } from '../src/interview/logic';
import type { Outcome } from '../src/interview/types';
import { html } from './render';

const noop = () => undefined;

const outcome: Outcome = {
  key: 'no_return_student',
  needsReturn: false,
  title: { bg: 'Не е нужна декларация', en: 'You do not need to file a return' },
  text: { bg: 'Текст от данните.', en: 'Text from the data.' },
};

describe('outcome screen', () => {
  it('draws the title and text of the outcome it is given, in Bulgarian by default', () => {
    const out = html(
      <OutcomeScreen step={{ previous: 'S7' }} outcome={outcome} onGoBack={noop} onHome={noop} />,
    );
    expect(out).toContain('Не е нужна декларация');
    expect(out).toContain('Текст от данните.');
    expect(out).toContain('data-testid="outcome-title"');
  });

  it('shows the not-legal-advice line only when the outcome is marked verify', () => {
    const plain = html(
      <OutcomeScreen step={{ previous: 'S7' }} outcome={outcome} onGoBack={noop} onHome={noop} />,
    );
    expect(plain).not.toContain('outcome-verify');
    const verify = html(
      <OutcomeScreen
        step={{ previous: 'S7' }}
        outcome={{ ...outcome, verify: true }}
        onGoBack={noop}
        onHome={noop}
      />,
    );
    expect(verify).toContain('data-testid="outcome-verify"');
    expect(verify).toContain('Това не е правна консултация');
  });

  it('has a Home button, and Back only when the step has a previous question', () => {
    const withPrev = html(
      <OutcomeScreen step={{ previous: 'S7' }} outcome={outcome} onGoBack={noop} onHome={noop} />,
    );
    expect(withPrev).toContain('data-testid="outcome-home"');
    expect(withPrev).toContain('Начало');
    expect(withPrev).toContain('data-testid="back"');
    const without = html(
      <OutcomeScreen step={{ previous: null }} outcome={outcome} onGoBack={noop} onHome={noop} />,
    );
    expect(without).toContain('data-testid="outcome-home"');
    expect(without).not.toContain('data-testid="back"');
  });

  it('goes Back to the step previous, like a question screen', () => {
    expect(backTarget({ previous: 'S7' })).toBe('S7');
  });
});
