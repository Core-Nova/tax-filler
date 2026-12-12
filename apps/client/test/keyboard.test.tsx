// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiChoice, SingleChoice } from '../src/interview/choices';
import {
  digitOf,
  isEditableTarget,
  isOtherControl,
  isPlainEnter,
  tileValueOf,
} from '../src/interview/keyboard';
import type { Question } from '../src/interview/types';
import { renderDom } from './dom';

const key = (k: string, over: Partial<KeyboardEvent> = {}) => ({
  key: k,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  shiftKey: false,
  ...over,
});

const byId = (id: string) => document.getElementById(id);

describe('keyboard helpers', () => {
  it('reads digits 1 to 9 only, without modifiers', () => {
    expect(digitOf(key('1'))).toBe(1);
    expect(digitOf(key('9'))).toBe(9);
    expect(digitOf(key('0'))).toBeNull();
    expect(digitOf(key('a'))).toBeNull();
    expect(digitOf(key('12'))).toBeNull();
    expect(digitOf(key('2', { ctrlKey: true }))).toBeNull();
    expect(digitOf(key('2', { metaKey: true }))).toBeNull();
    expect(digitOf(key('2', { altKey: true }))).toBeNull();
  });

  it('knows a plain Enter', () => {
    expect(isPlainEnter(key('Enter'))).toBe(true);
    expect(isPlainEnter(key('Enter', { shiftKey: true }))).toBe(false);
    expect(isPlainEnter(key('Enter', { ctrlKey: true }))).toBe(false);
    expect(isPlainEnter(key('a'))).toBe(false);
  });

  it('classifies targets', () => {
    document.body.innerHTML = `
      <input id="i"><textarea id="t"></textarea>
      <div data-testid="option-yes"><span id="inner">Да</span></div>
      <button id="b">Назад</button><a id="a" href="#">link</a><p id="p">text</p>`;
    expect(isEditableTarget(byId('i'))).toBe(true);
    expect(isEditableTarget(byId('t'))).toBe(true);
    expect(isEditableTarget(byId('b'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
    expect(tileValueOf(byId('inner'))).toBe('yes');
    expect(tileValueOf(byId('b'))).toBeNull();
    expect(isOtherControl(byId('b'))).toBe(true);
    expect(isOtherControl(byId('a'))).toBe(true);
    expect(isOtherControl(byId('p'))).toBe(false);
    expect(isOtherControl(byId('inner'))).toBe(false);
  });
});

const question: Question = {
  key: 'S2',
  block: 'situation',
  type: 'SINGLE',
  text: { bg: 'Въпрос', en: 'Question' },
  options: [
    { value: 'yes', label: { bg: 'Да', en: 'Yes' } },
    { value: 'no', label: { bg: 'Не', en: 'No' } },
  ],
};

function setup(props: { disabled?: boolean; keyboard?: boolean; value?: string } = {}) {
  const onSubmit = vi.fn();
  renderDom(
    <>
      <input data-testid="field" />
      <button data-testid="other">Назад</button>
      <SingleChoice
        question={question}
        value={props.value ?? ''}
        keyboard={props.keyboard ?? true}
        {...(props.disabled ? { disabled: true } : {})}
        onSubmit={onSubmit}
      />
    </>,
  );
  return onSubmit;
}
const wait = () =>
  act(async () => {
    vi.advanceTimersByTime(300);
  });

describe('SingleChoice keyboard', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('a digit picks the answer of that position and sends it', async () => {
    const onSubmit = setup();
    fireEvent.keyDown(document.body, { key: '2' });
    await wait();
    expect(onSubmit.mock.calls).toEqual([['no']]);
  });

  it('a digit past the last option does nothing', async () => {
    const onSubmit = setup();
    fireEvent.keyDown(document.body, { key: '5' });
    await wait();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('Enter continues with the chosen answer at once', () => {
    const onSubmit = setup({ value: 'yes' });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(onSubmit.mock.calls).toEqual([['yes']]);
  });

  it('Enter on a focused answer sends that answer', () => {
    const onSubmit = setup();
    fireEvent.keyDown(screen.getByTestId('option-no'), { key: 'Enter' });
    expect(onSubmit.mock.calls).toEqual([['no']]);
  });

  it('Enter with nothing chosen does nothing', () => {
    const onSubmit = setup();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps its meaning inside an input and on another button', async () => {
    const onSubmit = setup({ value: 'yes' });
    fireEvent.keyDown(screen.getByTestId('field'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByTestId('field'), { key: '1' });
    fireEvent.keyDown(screen.getByTestId('other'), { key: 'Enter' });
    await wait();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('is a no-op when disabled', async () => {
    const onSubmit = setup({ disabled: true, value: 'yes' });
    fireEvent.keyDown(document.body, { key: '1' });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    await wait();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('listens to nothing without the keyboard flag', async () => {
    const onSubmit = setup({ keyboard: false, value: 'yes' });
    fireEvent.keyDown(document.body, { key: '1' });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    await wait();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByTestId('keys-hint')).toBeNull();
  });
});

const multi: Question = { ...question, key: 'S1', type: 'MULTI' };

function setupMulti() {
  const onToggle = vi.fn();
  const view = renderDom(
    <>
      <button data-testid="other">Назад</button>
      <MultiChoice question={multi} value={[]} onToggle={onToggle} />
    </>,
  );
  return { onToggle, view };
}

describe('MultiChoice keyboard', () => {
  it('Space on a focused answer ticks it, as a checkbox does', () => {
    const { onToggle, view } = setupMulti();
    fireEvent.keyDown(within(view.container).getByTestId('option-no'), { key: ' ' });
    expect(onToggle.mock.calls).toEqual([['no']]);
  });

  it('Space elsewhere, or with a modifier, does nothing', () => {
    const { onToggle, view } = setupMulti();
    fireEvent.keyDown(document.body, { key: ' ' });
    fireEvent.keyDown(within(view.container).getByTestId('other'), { key: ' ' });
    fireEvent.keyDown(within(view.container).getByTestId('option-yes'), {
      key: ' ',
      ctrlKey: true,
    });
    expect(onToggle).not.toHaveBeenCalled();
  });
});
