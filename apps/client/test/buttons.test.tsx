// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LinkButton, PrimaryButton, SecondaryButton } from '../src/components/ui';
import { renderDom } from './dom';

describe('PrimaryButton', () => {
  it('default: a named button that calls onPress', () => {
    const onPress = vi.fn();
    renderDom(<PrimaryButton testID="go" label="Напред" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Напред' });
    expect(button.getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('disabled: marked disabled and not pressable', () => {
    const onPress = vi.fn();
    renderDom(<PrimaryButton testID="go" label="Напред" disabled onPress={onPress} />);
    const button = screen.getByTestId('go');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByText('Напред')).toBeTruthy();
  });

  it('loading: shows progress instead of the label and cannot be pressed twice', () => {
    const onPress = vi.fn();
    renderDom(<PrimaryButton testID="go" label="Напред" loading onPress={onPress} />);
    const button = screen.getByTestId('go');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByText('Напред')).toBeNull();
    expect(button.querySelector('[role="progressbar"]')).not.toBeNull();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('loading: keeps the label as its name and hides the spinner from assistive tech', () => {
    renderDom(<PrimaryButton testID="go" label="Напред" loading onPress={() => undefined} />);
    const button = screen.getByTestId('go');
    expect(button.getAttribute('aria-label')).toBe('Напред');
    expect(button.getAttribute('aria-busy')).toBe('true');
    const spinner = button.querySelector('[role="progressbar"]');
    expect(spinner?.getAttribute('aria-hidden')).toBe('true');
  });

  it('exposes the role and the description link for assistive tech', () => {
    renderDom(
      <PrimaryButton
        testID="go"
        label="Напред"
        hint="Първо попълни полето"
        describedBy="why"
        onPress={() => undefined}
      />,
    );
    const button = screen.getByTestId('go');
    expect(button.getAttribute('aria-describedby')).toBe('why');
    expect(button.getAttribute('role')).toBe('button');
  });
});

describe('SecondaryButton', () => {
  it('is a named button that calls onPress', () => {
    const onPress = vi.fn();
    renderDom(<SecondaryButton testID="second" label="Назад" onPress={onPress} />);
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('LinkButton', () => {
  it('has the link role and its plain accessibility label when the text is decorated', () => {
    const onPress = vi.fn();
    renderDom(
      <LinkButton testID="more" label="Повече ›" accessibilityLabel="Повече" onPress={onPress} />,
    );
    fireEvent.click(screen.getByRole('link', { name: 'Повече' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
