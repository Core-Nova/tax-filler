// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Field, Screen, Tap, Text, screenColumn } from '../src/components/ui';
import { size } from '../src/theme/tokens';
import { renderDom } from './dom';

describe('Tap', () => {
  it('default: a named button that is at least the minimum tap target and calls onPress', () => {
    const onPress = vi.fn();
    renderDom(
      <Tap testID="t" accessibilityRole="button" accessibilityLabel="Запази" onPress={onPress}>
        <Text>Запази</Text>
      </Tap>,
    );
    const button = screen.getByRole('button', { name: 'Запази' });
    expect(button.style.minHeight).toBe(`${size.minTapTarget}px`);
    expect(button.style.minWidth).toBe(`${size.minTapTarget}px`);
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('disabled: marked disabled and not pressable', () => {
    const onPress = vi.fn();
    renderDom(
      <Tap
        testID="t"
        accessibilityRole="button"
        accessibilityLabel="Запази"
        disabled
        onPress={onPress}
      >
        <Text>Запази</Text>
      </Tap>,
    );
    const button = screen.getByTestId('t');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('a style function still gets the minimum size', () => {
    renderDom(
      <Tap
        testID="t"
        accessibilityRole="button"
        accessibilityLabel="x"
        style={() => ({ opacity: 0.5 })}
      />,
    );
    expect(screen.getByTestId('t').style.minHeight).toBe(`${size.minTapTarget}px`);
  });
});

describe('Text', () => {
  it('a header is exposed as a heading with its level', () => {
    renderDom(
      <Text variant="title" accessibilityRole="header">
        Декларация
      </Text>,
    );
    expect(screen.getByRole('heading', { name: 'Декларация', level: 1 })).toBeTruthy();
  });

  it('an alert and a live region are announced', () => {
    renderDom(
      <>
        <Text accessibilityRole="alert">Грешка</Text>
        <Text aria-live="polite" testID="live">
          Запазено
        </Text>
      </>,
    );
    expect(screen.getByRole('alert').textContent).toBe('Грешка');
    expect(screen.getByTestId('live').getAttribute('aria-live')).toBe('polite');
  });
});

describe('Screen', () => {
  it('renders its body and footer; scroll wraps the body in a scroll view', () => {
    renderDom(
      <Screen scroll footer={<Text>Долу</Text>}>
        <Text>Горе</Text>
      </Screen>,
    );
    expect(screen.getByTestId('screen-scroll').textContent).toContain('Горе');
    expect(screen.getByText('Долу')).toBeTruthy();
  });

  it('without scroll there is no scroll view', () => {
    renderDom(
      <Screen>
        <Text>Горе</Text>
      </Screen>,
    );
    expect(screen.queryByTestId('screen-scroll')).toBeNull();
  });

  it('the column cap grows with the width and with the wide flag', () => {
    expect(screenColumn(375, false)).toBeUndefined();
    expect(screenColumn(1000, false)).toBe(size.phoneColumn);
    expect(screenColumn(1000, true)).toBeGreaterThanOrEqual(size.phoneColumn);
  });
});

describe('Field', () => {
  it('labels the input, reports changes and keeps the numeric keyboard hint', () => {
    const onChangeText = vi.fn();
    renderDom(<Field label="Сума" keyboardType="decimal-pad" onChangeText={onChangeText} />);
    const input = screen.getByLabelText('Сума');
    fireEvent.change(input, { target: { value: '12,50' } });
    expect(onChangeText).toHaveBeenCalledWith('12,50');
    expect(input.getAttribute('inputmode')).toBe('decimal');
  });

  it('an error replaces the hint and is an alert', () => {
    renderDom(<Field label="Сума" hint="в лева" error="Невалидна сума" />);
    expect(screen.getByRole('alert').textContent).toBe('Невалидна сума');
    expect(screen.queryByText('в лева')).toBeNull();
  });

  it('the hint shows when there is no error', () => {
    renderDom(<Field label="Сума" hint="в лева" />);
    expect(screen.getByText('в лева')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
