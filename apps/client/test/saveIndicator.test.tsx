// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SaveIndicator } from '../src/features/questionnaire/components/SaveIndicator';
import { Providers } from '../src/providers';
import { renderDom } from './dom';

describe('Saved indicator', () => {
  it('is a polite live region that is empty while idle', () => {
    renderDom(<SaveIndicator state="idle" onRetry={vi.fn()} />);
    const box = screen.getByTestId('save-indicator');
    expect(box.getAttribute('aria-live')).toBe('polite');
    expect(screen.queryByTestId('save-text')).toBeNull();
    expect(screen.queryByTestId('save-retry')).toBeNull();
  });

  it('shows Saving and Saved in Bulgarian', () => {
    const view = renderDom(<SaveIndicator state="saving" onRetry={vi.fn()} />);
    expect(screen.getByTestId('save-text').textContent).toContain('Запазваме');
    view.rerender(
      <Providers>
        <SaveIndicator state="saved" onRetry={vi.fn()} />
      </Providers>,
    );
    expect(screen.getByTestId('save-text').textContent).toContain('Запазено');
    expect(screen.queryByTestId('save-retry')).toBeNull();
  });

  it('shows the queued state with a Retry that asks to try now', () => {
    const onRetry = vi.fn();
    renderDom(<SaveIndicator state="queued" onRetry={onRetry} />);
    expect(screen.getByTestId('save-text').textContent).toContain('Не е запазено');
    fireEvent.click(screen.getByTestId('save-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
