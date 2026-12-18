// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ShortcutsHost } from '../src/components/ShortcutsHost';
import { SHORTCUT_ROWS, shortcutOf, useShortcuts } from '../src/interview/shortcuts';
import { messages } from '../src/i18n/messages';
import { renderDom } from './dom';

const key = (k: string, over: Partial<KeyboardEvent> = {}) => ({
  key: k,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  shiftKey: false,
  ...over,
});

describe('shortcutOf', () => {
  it('maps the keys of the taxpayer flow', () => {
    expect(shortcutOf(key('ArrowRight', { altKey: true }), false)).toBe('next');
    expect(shortcutOf(key('ArrowLeft', { altKey: true }), false)).toBe('back');
    expect(shortcutOf(key('k', { ctrlKey: true }), false)).toBe('search');
    expect(shortcutOf(key('K', { metaKey: true }), false)).toBe('search');
    expect(shortcutOf(key('/'), false)).toBe('search');
    expect(shortcutOf(key('?', { shiftKey: true }), false)).toBe('help');
    expect(shortcutOf(key('Escape'), false)).toBe('close');
    expect(shortcutOf(key('ArrowRight'), false)).toBeNull();
    expect(shortcutOf(key('a'), false)).toBeNull();
  });

  it('ignores plain keys while typing, but not Escape, the Alt arrows or Ctrl+K', () => {
    expect(shortcutOf(key('/'), true)).toBeNull();
    expect(shortcutOf(key('?'), true)).toBeNull();
    expect(shortcutOf(key('Escape'), true)).toBe('close');
    expect(shortcutOf(key('ArrowRight', { altKey: true }), true)).toBe('next');
    expect(shortcutOf(key('k', { ctrlKey: true }), true)).toBe('search');
  });
});

function Probe(props: { next: () => void; back: () => void; help: () => void; close: () => void }) {
  useShortcuts(props);
  return <input data-testid="field" />;
}

describe('useShortcuts', () => {
  it('calls the handler of the pressed shortcut and stops the browser going back', () => {
    const next = vi.fn();
    const back = vi.fn();
    renderDom(<Probe next={next} back={back} help={vi.fn()} close={vi.fn()} />);
    const ev = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, cancelable: true });
    act(() => {
      document.body.dispatchEvent(ev);
    });
    expect(back).toHaveBeenCalledTimes(1);
    expect(ev.defaultPrevented).toBe(true);
    fireEvent.keyDown(document.body, { key: 'ArrowRight', altKey: true });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('ignores "?" and "/" typed in a field, but Escape still arrives', () => {
    const help = vi.fn();
    const close = vi.fn();
    renderDom(<Probe next={vi.fn()} back={vi.fn()} help={help} close={close} />);
    const field = screen.getByTestId('field');
    fireEvent.keyDown(field, { key: '?' });
    expect(help).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: '?' });
    expect(help).toHaveBeenCalledTimes(1);
  });
});

describe('shortcuts dialog', () => {
  it('opens with "?", lists every shortcut and closes with Escape and the button', () => {
    renderDom(<ShortcutsHost />);
    expect(screen.queryByTestId('shortcuts-dialog')).toBeNull();
    fireEvent.keyDown(document.body, { key: '?' });
    const dialog = screen.getByTestId('shortcuts-dialog');
    expect(dialog.getAttribute('role')).toBe('dialog');
    for (const row of SHORTCUT_ROWS) {
      expect(screen.getByTestId(`shortcut-keys-${row.label}`).textContent).toBe(row.keys);
    }
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('shortcuts-dialog')).toBeNull();
    fireEvent.keyDown(document.body, { key: '?' });
    fireEvent.click(screen.getByTestId('shortcuts-close'));
    expect(screen.queryByTestId('shortcuts-dialog')).toBeNull();
  });

  it('does not open while typing in a field', () => {
    renderDom(
      <>
        <input data-testid="f" />
        <ShortcutsHost />
      </>,
    );
    fireEvent.keyDown(screen.getByTestId('f'), { key: '?' });
    expect(screen.queryByTestId('shortcuts-dialog')).toBeNull();
  });

  it('has text in Bulgarian and English for every row', () => {
    for (const lang of ['bg', 'en'] as const) {
      for (const row of SHORTCUT_ROWS) expect(messages[lang][row.label]).toBeTruthy();
      expect(messages[lang]['shortcuts.title']).toBeTruthy();
      expect(messages[lang]['review.printDraft']).toBeTruthy();
    }
  });
});
