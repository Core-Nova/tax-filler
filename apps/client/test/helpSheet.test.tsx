// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HelpSheet } from '../src/features/questionnaire/components/HelpSheet';
import { QuestionHeading } from '../src/features/questionnaire/components/QuestionHeading';
import { SingleChoice } from '../src/interview/choices';
import { UNSURE_VALUE, orderedOptions } from '../src/interview/logic';
import type { Question } from '../src/interview/types';
import { renderDom } from './dom';

const question: Question = {
  key: 'S2',
  block: 'situation',
  type: 'SINGLE',
  text: { bg: 'Живеете ли в България?', en: 'Do you live in Bulgaria?' },
  help: { bg: 'Така разбираме резидентството.', en: 'This tells us residency.' },
  options: [
    { value: UNSURE_VALUE, label: { bg: 'Не съм сигурен', en: 'Not sure' } },
    { value: 'yes', label: { bg: 'Да', en: 'Yes' } },
    { value: 'no', label: { bg: 'Не', en: 'No' } },
  ],
};

describe('"Why do we ask?" sheet', () => {
  it('is closed at first and opens from the link with the server text', () => {
    renderDom(<QuestionHeading question={question} showAvatar={false} />);
    expect(screen.queryByTestId('help-sheet')).toBeNull();
    fireEvent.click(screen.getByTestId('help-link'));
    expect(screen.getByTestId('help-sheet')).toBeTruthy();
    expect(screen.getByTestId('help-text').textContent).toBe('Така разбираме резидентството.');
  });

  it('asks to close from the Close button and from the backdrop', () => {
    const onClose = vi.fn();
    renderDom(<HelpSheet visible text="Текст" onClose={onClose} />);
    fireEvent.click(screen.getByTestId('help-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('help-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders nothing while not visible', () => {
    renderDom(<HelpSheet visible={false} text="Текст" onClose={vi.fn()} />);
    expect(screen.queryByTestId('help-sheet')).toBeNull();
  });

  it('shows no link for a question without help', () => {
    const bare: Question = {
      key: question.key,
      block: question.block,
      type: question.type,
      text: question.text,
    };
    renderDom(<QuestionHeading question={bare} showAvatar={false} />);
    expect(screen.queryByTestId('help-link')).toBeNull();
  });
});

describe('"Not sure" option', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('goes last in the order and in the number keys', () => {
    expect(orderedOptions(question).map((o) => o.value)).toEqual(['yes', 'no', UNSURE_VALUE]);
  });

  it('is sent like any other answer after the short delay', async () => {
    const onSubmit = vi.fn();
    renderDom(<SingleChoice question={question} value="" onSubmit={onSubmit} />);
    fireEvent.click(screen.getByTestId(`option-${UNSURE_VALUE}`));
    expect(onSubmit).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(onSubmit.mock.calls).toEqual([[UNSURE_VALUE]]);
  });
});
