// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ThemeSection } from '../src/features/settings/components/ThemeSection';
import { useColors, useTheme } from '../src/providers';
import { parseThemeMode, resolveScheme } from '../src/theme/themeMode';
import { createMemoryStore } from '../src/features/questionnaire/model/keyValueStore';
import { loadThemeMode, saveThemeMode } from '../src/theme/themePreference';
import { palette } from '../src/theme/tokens';
import { renderDom } from './dom';

describe('theme mode', () => {
  it('follows the device unless a mode is chosen', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });

  it('reads only known stored values', () => {
    expect(parseThemeMode('dark')).toBe('dark');
    expect(parseThemeMode('purple')).toBe('system');
    expect(parseThemeMode(null)).toBe('system');
  });

  it('saves and loads the choice', async () => {
    const store = createMemoryStore();
    expect(await loadThemeMode(store)).toBe('system');
    await saveThemeMode('dark', store);
    expect(await loadThemeMode(store)).toBe('dark');
  });

  it('never throws on a broken store', async () => {
    const broken = {
      get: vi.fn().mockRejectedValue(new Error('x')),
      set: vi.fn().mockRejectedValue(new Error('x')),
      remove: vi.fn(),
    };
    expect(await loadThemeMode(broken)).toBe('system');
    await expect(saveThemeMode('light', broken)).resolves.toBeUndefined();
  });
});

function Probe() {
  const { scheme } = useTheme();
  return <span data-testid="probe" data-bg={useColors().background} data-scheme={scheme} />;
}

describe('theme switch', () => {
  it('changes every colour read through the theme at once', async () => {
    const view = renderDom(
      <>
        <ThemeSection />
        <Probe />
      </>,
    );
    expect(view.getByTestId('probe').dataset.bg).toBe(palette.light.background);
    await act(async () => {
      fireEvent.click(view.getByTestId('theme-dark'));
    });
    expect(view.getByTestId('probe').dataset.scheme).toBe('dark');
    expect(view.getByTestId('probe').dataset.bg).toBe(palette.dark.background);
    await act(async () => {
      fireEvent.click(view.getByTestId('theme-light'));
    });
    expect(view.getByTestId('probe').dataset.bg).toBe(palette.light.background);
  });
});
