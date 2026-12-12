// @vitest-environment jsdom
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ConnectionBanner } from '../src/features/connection/components/ConnectionBanner';
import { setOnline } from '../src/features/connection/model/connectionStore';
import { renderDom } from './dom';

afterEach(() => act(() => setOnline(true)));

describe('connection banner', () => {
  it('is an always-present polite live region that is empty while online', () => {
    renderDom(<ConnectionBanner />);
    const box = screen.getByTestId('connection-banner');
    expect(box.getAttribute('aria-live')).toBe('polite');
    expect(box.getAttribute('role')).toBe('status'); // an empty alert would sit beside every field error
    expect(screen.queryByTestId('connection-text')).toBeNull();
  });

  it('says "Няма връзка" and that answers are kept when the connection is lost, then goes away', () => {
    renderDom(<ConnectionBanner />);
    act(() => setOnline(false));
    expect(screen.getByTestId('connection-text').textContent).toContain('Няма връзка');
    expect(screen.getByTestId('connection-text').textContent).toContain('пазят');
    act(() => setOnline(true));
    expect(screen.queryByTestId('connection-text')).toBeNull();
  });

  it('follows the browser offline and online events', () => {
    renderDom(<ConnectionBanner />);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByTestId('connection-text')).toBeTruthy();
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByTestId('connection-text')).toBeNull();
  });
});
