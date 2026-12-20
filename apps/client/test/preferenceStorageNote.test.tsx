// @vitest-environment jsdom
import { act, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { Appearance, Platform } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { EntityPicker } from '../src/features/portal/components/PortalHeader';
import { PortalProvider } from '../src/features/portal/hooks/PortalProvider';
import { ENTITY_CHOICE_KEY } from '../src/features/portal/model/entities';
import { ThemeSection } from '../src/features/settings/components/ThemeSection';
import { messages } from '../src/i18n/messages';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { THEME_STORAGE_KEY } from '../src/theme/themeMode';
import { renderDom } from './dom';
import { CLIENT_A, CLIENT_B, entity, fakePortalApi } from './portalFixtures';

/**
 * V18 (review CK4): the two browser preferences say at their control that the choice is remembered on this device,
 * on the web only, and nothing is written until the person acts.
 */
const NOTE = 'Изборът се помни на това устройство.';
const os = Platform as { OS: string };
const WEB_OS = Platform.OS;
const a = entity('Alpha', CLIENT_A);
const b = entity('Beta', CLIENT_B);

function renderPicker() {
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <PortalProvider api={fakePortalApi({})} entities={[a, b]}>
        <EntityPicker />
      </PortalProvider>
    </PlatformProvider>,
  );
}

let written: string[];

beforeEach(() => {
  localStorage.clear();
  written = [];
  const real = Storage.prototype.setItem.bind(localStorage);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k, v) => {
    written.push(k);
    real(k, v);
  });
  setFlagOverride('portal.entity_switcher', true);
});

afterEach(() => {
  os.OS = WEB_OS;
  setFlagOverride('portal.entity_switcher', undefined);
  vi.restoreAllMocks();
});

describe('preference storage note (V18)', () => {
  it('has a Bulgarian and an English text', () => {
    expect(messages.bg['storage.rememberedNote']).toBe(NOTE);
    expect(messages.en['storage.rememberedNote']).toBe('Your choice is remembered on this device.');
  });

  it('theme: the line is shown on the web and the group is described by it; mounting writes nothing; a change writes its key only', async () => {
    renderDom(<ThemeSection />);
    const note = dom.getByTestId('theme-remembered');
    expect(note.textContent).toBe(NOTE);
    expect(note.id).toBe('theme-remembered');
    expect(dom.getByRole('radiogroup').getAttribute('aria-describedby')).toBe(note.id);
    await act(() => Promise.resolve());
    expect(written).toEqual([]);
    expect(localStorage).toHaveLength(0);
    await act(() => {
      fireEvent.click(dom.getByTestId('theme-dark'));
      return Promise.resolve();
    });
    expect(written).toEqual([THEME_STORAGE_KEY]);
    expect(Object.keys(localStorage)).toEqual([THEME_STORAGE_KEY]);
  });

  it('entity chooser: the line is shown on the web and the group is described by it; mounting writes nothing; a choice writes its key only', async () => {
    renderPicker();
    const note = dom.getByTestId('portal-entity-remembered');
    expect(note.textContent).toBe(NOTE);
    expect(dom.getByRole('radiogroup').getAttribute('aria-describedby')).toBe(note.id);
    await act(() => Promise.resolve());
    expect(written).toEqual([]);
    expect(localStorage).toHaveLength(0);
    fireEvent.click(dom.getByTestId(`portal-entity-${a.id}`));
    await waitFor(() => {
      expect(written).toEqual([ENTITY_CHOICE_KEY]);
    });
    expect(Object.keys(localStorage)).toEqual([ENTITY_CHOICE_KEY]);
  });

  it('on a phone neither line is drawn and neither control points at one', () => {
    // react-native-web has no native colour-scheme call; the providers make it on a phone
    Appearance.setColorScheme = vi.fn(() => undefined);
    os.OS = 'ios';
    const theme = renderDom(<ThemeSection />);
    expect(dom.queryByTestId('theme-remembered')).toBeNull();
    expect(dom.getByRole('radiogroup').hasAttribute('aria-describedby')).toBe(false);
    theme.unmount();
    renderPicker();
    expect(dom.queryByTestId('portal-entity-remembered')).toBeNull();
    expect(dom.getByRole('radiogroup').hasAttribute('aria-describedby')).toBe(false);
  });
});
