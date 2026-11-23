// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { Synthetic } from '@taxfiller/test-data';
import { describe, expect, it, vi } from 'vitest';
import { QuestionScreen } from '../src/features/questionnaire/components/QuestionScreen';
import { QuestionRenderer } from '../src/interview/QuestionRenderer';
import type { AnswerValue, Question, Step } from '../src/interview/types';
import { renderDom } from './dom';

const text = (bg: string) => ({ bg, en: bg });
const yesNo = [
  { value: 'yes', label: { bg: 'Да', en: 'Yes' } },
  { value: 'no', label: { bg: 'Не', en: 'No' } },
  { value: 'none', label: { bg: 'Нищо от тях', en: 'None' }, exclusive: true },
];

function question(type: string, extra: Partial<Question> = {}): Question {
  return { key: 'Q1', block: 'b', type, text: text('Въпрос?'), ...extra };
}

/** Renders one question the way the phone does and returns its submit spy. */
function setup(q: Question, stored: AnswerValue | null = null, serverError?: string) {
  const onSubmit = vi.fn();
  renderDom(
    <QuestionRenderer
      key={q.key}
      question={q}
      currency="EUR"
      stored={stored}
      serverError={serverError}
      busy={false}
      header={null}
      onSubmit={onSubmit}
    />,
  );
  return onSubmit;
}

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
const input = (testId: string) => (screen.getByTestId(testId) as HTMLInputElement).value;
const next = () => fireEvent.click(screen.getByTestId('continue'));
const errorOf = () => screen.queryByTestId('field-error')?.textContent ?? null;

const enter = (day: string, month: string, year: string) => {
  type('field-day', day);
  type('field-month', month);
  type('field-year', year);
};

const stepOf = (q: Question): Step => ({
  schemaVersion: 1,
  question: q,
  done: false,
  previous: null,
  progress: { answered: 0, total: 3 },
  blocks: [{ key: 'b', title: { bg: 'Блок', en: 'Block' }, state: 'current' }],
});

function screenFor(q: Question, serverError?: string) {
  const onSubmit = vi.fn();
  renderDom(
    <QuestionScreen
      step={stepOf(q)}
      question={q}
      currency="EUR"
      stored={null}
      busy={false}
      serverError={serverError}
      onSubmit={onSubmit}
      onGoBack={() => undefined}
      onHome={() => undefined}
    />,
  );
  return onSubmit;
}

describe('amount (MONEY)', () => {
  const money = question('MONEY', { min: 0 });

  it('sends a Bulgarian-format amount as a dot decimal string', () => {
    const onSubmit = setup(money);
    type('field-money', '12 345,50');
    next();
    expect(onSubmit).toHaveBeenCalledWith('12345.50');
    expect(errorOf()).toBeNull();
  });

  it('pads one decimal and accepts a whole amount', () => {
    const onSubmit = setup(money);
    type('field-money', '7,5');
    next();
    expect(onSubmit).toHaveBeenLastCalledWith('7.50');
    type('field-money', '100');
    next();
    expect(onSubmit).toHaveBeenLastCalledWith('100.00');
  });

  it('refuses text and shows the error under the field', () => {
    const onSubmit = setup(money);
    type('field-money', 'много');
    next();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(errorOf()).toContain('Въведи число');
  });

  it('refuses a negative amount when the question has a minimum of zero', () => {
    const onSubmit = setup(money);
    type('field-money', '-5');
    next();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(errorOf()).toContain('твърде малко');
  });

  it('refuses a third decimal and an empty field', () => {
    const onSubmit = setup(money);
    type('field-money', '1,234');
    next();
    expect(errorOf()).toContain('два знака');
    type('field-money', '');
    next();
    expect(errorOf()).toContain('Напиши отговор');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('clears the error when the user edits and shows the stored value in the user format', () => {
    setup(money, '12345.50');
    expect(input('field-money')).toBe('12 345,50');
    type('field-money', 'x');
    next();
    expect(errorOf()).not.toBeNull();
    type('field-money', '1');
    expect(errorOf()).toBeNull();
  });
});

describe('number (NUMBER)', () => {
  const number = question('NUMBER', { min: 0, max: 20 });

  it('sends an integer', () => {
    const onSubmit = setup(number);
    type('field-number', '3');
    next();
    expect(onSubmit).toHaveBeenCalledWith(3);
  });

  it('refuses a decimal, text and values out of bounds', () => {
    const onSubmit = setup(number);
    type('field-number', '2,5');
    next();
    expect(errorOf()).toContain('цяло число');
    type('field-number', 'abc');
    next();
    expect(errorOf()).toContain('Въведи число');
    type('field-number', '21');
    next();
    expect(errorOf()).toContain('твърде голямо');
    type('field-number', '-1');
    next();
    expect(errorOf()).toContain('твърде малко');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('percent (PERCENT)', () => {
  const percent = question('PERCENT', { min: 0, max: 100 });

  it('sends an integer for a whole percent and a decimal string otherwise', () => {
    const onSubmit = setup(percent);
    type('field-percent', '50');
    next();
    expect(onSubmit).toHaveBeenLastCalledWith(50);
    type('field-percent', '12,5 %');
    next();
    expect(onSubmit).toHaveBeenLastCalledWith('12.5');
  });

  it('refuses text and values above the maximum', () => {
    const onSubmit = setup(percent);
    type('field-percent', 'половин');
    next();
    expect(errorOf()).toContain('Въведи число');
    type('field-percent', '101');
    next();
    expect(errorOf()).toContain('твърде голямо');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('date (DATE)', () => {
  const date = question('DATE');

  it('sends YYYY-MM-DD with zero padding', () => {
    const onSubmit = setup(date);
    enter('5', '3', '2026');
    next();
    expect(onSubmit).toHaveBeenCalledWith('2026-03-05');
  });

  it('accepts 29 February in a leap year only', () => {
    const onSubmit = setup(date);
    enter('29', '2', '2024');
    next();
    expect(onSubmit).toHaveBeenLastCalledWith('2024-02-29');
    enter('29', '2', '2026');
    next();
    expect(errorOf()).toContain('истинска дата');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('refuses impossible dates', () => {
    const onSubmit = setup(date);
    for (const [d, m, y] of [
      ['31', '4', '2026'],
      ['0', '5', '2026'],
      ['15', '13', '2026'],
      ['15', '5', '26'],
    ]) {
      enter(d!, m!, y!);
      next();
      expect(errorOf()).toContain('истинска дата');
    }
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps only digits and shows a stored date in the three fields', () => {
    setup(date, '2025-12-31');
    expect([input('field-day'), input('field-month'), input('field-year')]).toEqual([
      '31',
      '12',
      '2025',
    ]);
    type('field-day', '1a');
    expect(input('field-day')).toBe('1');
  });
});

describe('text (TEXT)', () => {
  it('sends the trimmed text', () => {
    const onSubmit = setup(question('TEXT'));
    type('field-text', '  Нещо важно  ');
    next();
    expect(onSubmit).toHaveBeenCalledWith('Нещо важно');
  });

  it('refuses an empty answer and one longer than maxLength', () => {
    const onSubmit = setup(question('TEXT', { maxLength: 5 }));
    type('field-text', '   ');
    next();
    expect(errorOf()).toContain('Напиши отговор');
    expect(screen.getByTestId('field-text').getAttribute('maxlength')).toBe('5');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows an unknown question type as a text field and sends the raw string', () => {
    const onSubmit = setup(question('SOMETHING_NEW'));
    type('field-text', 'abc');
    next();
    expect(onSubmit).toHaveBeenCalledWith('abc');
  });
});

describe('country (COUNTRY)', () => {
  it('picks a country from the list and sends its ISO code', () => {
    const onSubmit = setup(question('COUNTRY'));
    type('field-country-search', 'Герман');
    fireEvent.click(screen.getByTestId('country-DE'));
    expect(screen.getByTestId('country-selected').textContent).toContain('DE');
    next();
    expect(onSubmit).toHaveBeenCalledWith('DE');
  });

  it('says so when nothing matches and refuses Continue without a pick', () => {
    const onSubmit = setup(question('COUNTRY'));
    type('field-country-search', 'zzzzzzzz');
    expect(screen.queryByTestId('country-DE')).toBeNull();
    next();
    expect(errorOf()).toContain('Напиши отговор');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('identifier (IDENTIFIER)', () => {
  const synthetic = new Synthetic(21);
  const egn = synthetic.egn();
  const eik = synthetic.eik();
  const ident = question('IDENTIFIER', { kinds: ['EGN', 'EIK'] });

  it('sends a valid number as digits', () => {
    const onSubmit = setup(ident);
    type('field-identifier', egn);
    next();
    expect(onSubmit).toHaveBeenCalledWith(egn);
    type('field-identifier', eik);
    next();
    expect(onSubmit).toHaveBeenLastCalledWith(eik);
  });

  it('keeps only digits and stops at the longest allowed length', () => {
    setup(ident);
    type('field-identifier', '12 ab-34');
    expect(input('field-identifier')).toBe('1234');
    type('field-identifier', '1'.repeat(20));
    expect(input('field-identifier')).toHaveLength(13);
    expect(screen.getByTestId('field-identifier').getAttribute('maxlength')).toBe('13');
  });

  it('allows ten digits only when only EGN is asked', () => {
    setup(question('IDENTIFIER', { kinds: ['EGN'] }));
    expect(screen.getByTestId('field-identifier').getAttribute('maxlength')).toBe('10');
  });

  it('shows an error for a short number and for a wrong check digit', () => {
    const onSubmit = setup(ident);
    type('field-identifier', '12345');
    next();
    expect(errorOf()).toContain('правилния брой цифри');
    type('field-identifier', egn.slice(0, 9) + String((Number(egn[9]) + 1) % 10));
    next();
    expect(errorOf()).toContain('не е верен');
    type('field-identifier', '');
    next();
    expect(errorOf()).toContain('Напиши отговор');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows a refusal from the server under the field', () => {
    setup(ident, null, 'not_an_identifier');
    expect(errorOf()).toContain('не е верен');
  });

  it('never writes the number to the console', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    setup(ident);
    type('field-identifier', egn);
    next();
    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(egn);
      spy.mockRestore();
    }
  });
});

describe('single choice (SINGLE)', () => {
  it('sends the tapped option after the short confirmation delay, with no Continue button', async () => {
    vi.useFakeTimers();
    try {
      const onSubmit = setup(question('SINGLE', { options: yesNo }));
      expect(screen.queryByTestId('continue')).toBeNull();
      fireEvent.click(screen.getByTestId('option-no'));
      await act(async () => {
        vi.advanceTimersByTime(500);
      });
      expect(onSubmit.mock.calls).toEqual([['no']]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('multi choice (MULTI)', () => {
  const multi = question('MULTI', { options: yesNo });

  it('keeps Continue disabled until something is chosen, then sends the list', () => {
    const onSubmit = setup(multi);
    const go = screen.getByTestId('continue');
    expect(go.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(go);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('option-yes'));
    fireEvent.click(screen.getByTestId('option-no'));
    next();
    expect(onSubmit).toHaveBeenCalledWith(['yes', 'no']);
  });

  it('an exclusive option clears the others and is cleared by another pick', () => {
    const onSubmit = setup(multi);
    fireEvent.click(screen.getByTestId('option-yes'));
    fireEvent.click(screen.getByTestId('option-none'));
    next();
    expect(onSubmit).toHaveBeenLastCalledWith(['none']);
    fireEvent.click(screen.getByTestId('option-yes'));
    next();
    expect(onSubmit).toHaveBeenLastCalledWith(['yes']);
  });

  it('a second tap removes a choice', () => {
    const onSubmit = setup(multi, ['yes', 'no']);
    fireEvent.click(screen.getByTestId('option-yes'));
    next();
    expect(onSubmit).toHaveBeenCalledWith(['no']);
  });
});

describe('through the whole question screen', () => {
  it('an amount typed on the screen reaches onSubmit', () => {
    const onSubmit = screenFor(question('MONEY', { min: 0 }));
    expect(screen.getByTestId('question-text').textContent).toBe('Въпрос?');
    type('field-money', '1 000,5');
    next();
    expect(onSubmit).toHaveBeenCalledWith('1000.50');
  });

  it('an identifier typed on the screen reaches onSubmit and a bad one shows the error', () => {
    const egn = new Synthetic(5).egn();
    const onSubmit = screenFor(question('IDENTIFIER', { kinds: ['EGN'] }));
    type('field-identifier', '1234567890');
    next();
    expect(errorOf()).not.toBeNull();
    type('field-identifier', egn);
    next();
    expect(onSubmit).toHaveBeenCalledWith(egn);
  });

  it('a busy screen cannot submit twice', () => {
    const onSubmit = vi.fn();
    const q = question('MONEY');
    renderDom(
      <QuestionScreen
        step={stepOf(q)}
        question={q}
        currency="EUR"
        stored="5.00"
        busy
        onSubmit={onSubmit}
        onGoBack={() => undefined}
        onHome={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId('continue'));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
