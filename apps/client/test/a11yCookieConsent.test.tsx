// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CookieConsent } from '../src/features/cookieConsent/components/CookieConsent';
import { LegalFooter } from '../src/features/legal/components/LegalFooter';
import { resetConsent } from '../src/features/cookieConsent/model/consentStore';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { createMemoryStore } from '../src/features/questionnaire/model/keyValueStore';
import { contrast, palette } from '../src/theme/tokens';
import { renderDom } from './dom';
import { auditClient } from './support/a11yAudit';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router }));

const clock = () => new Date('2026-12-18T10:00:00.000Z');

async function mount() {
  renderDom(
    <>
      <CookieConsent store={createMemoryStore()} clock={clock} />
      <LegalFooter />
    </>,
  );
  await screen.findByTestId('cookie-banner');
}

beforeEach(() => {
  resetConsent();
  setFlagOverride('cookies.consent_banner', true);
});
afterEach(() => {
  cleanup();
  setFlagOverride('cookies.consent_banner', undefined);
  resetConsent();
});

const tapTargetHeight = (el: HTMLElement) => Number.parseFloat(el.style.minHeight);

describe('V09 cookie consent accessibility', () => {
  it('the static audit finds nothing in the feature (names, roles, headings, fixed heights)', () => {
    const found = auditClient(join(__dirname, '..')).filter((f) =>
      f.file.replace(/\\/g, '/').includes('features/cookieConsent/'),
    );
    expect(found).toEqual([]);
  });

  it('is a labelled region, not a modal dialog, and not a live region that interrupts', async () => {
    await mount();
    const banner = screen.getByTestId('cookie-banner');
    expect(banner.getAttribute('role')).toBe('region');
    expect(banner.getAttribute('aria-label')).toBeTruthy();
    const root = screen.getByTestId('cookie-consent');
    expect(root.querySelector('[aria-modal],[role=dialog],[role=alertdialog]')).toBeNull();
    expect(root.querySelector('[aria-live],[role=alert]')).toBeNull();
    expect(banner.querySelector('[role=heading]')).toBeTruthy();
  });

  it('every control is a real tab stop in reading order and at least 44 pt high', async () => {
    await mount();
    const root = screen.getByTestId('cookie-consent');
    const stops = [...root.querySelectorAll<HTMLElement>('button, [tabindex="0"], a[href]')];
    expect(stops.map((s) => s.getAttribute('data-testid'))).toEqual([
      'cookie-accept',
      'cookie-decline',
      'cookie-open-settings',
      'cookie-notice-link',
    ]);
    for (const stop of stops) {
      expect(stop.getAttribute('tabindex') === '-1').toBe(false);
      expect(tapTargetHeight(stop)).toBeGreaterThanOrEqual(44);
    }
    const accept = screen.getByTestId('cookie-accept');
    const decline = screen.getByTestId('cookie-decline');
    expect(accept.style.minHeight).toBe(decline.style.minHeight);
  });

  it('opening the settings moves focus to their heading; the switches are named, checked and 44 pt', async () => {
    await mount();
    await act(async () => void fireEvent.click(screen.getByTestId('cookie-open-settings')));
    expect(document.activeElement?.id).toBe('cookie-settings-heading');
    const sw = screen.getByTestId('cookie-purpose-analytics');
    expect(sw.getAttribute('role')).toBe('switch');
    expect(sw.getAttribute('aria-label')).toBeTruthy();
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(document.getElementById(sw.getAttribute('aria-describedby') ?? '')).toBeTruthy();
    expect(tapTargetHeight(sw)).toBeGreaterThanOrEqual(44);
    expect(screen.getByTestId('cookie-settings').getAttribute('role')).toBe('region');
  });

  it('the footer link sits in the legal footer navigation as a named link', async () => {
    await mount();
    const footer = screen.getByTestId('legal-footer');
    const link = screen.getByTestId('cookie-footer-link');
    expect(footer.contains(link)).toBe(true);
    expect(link.getAttribute('role')).toBe('link');
    expect(link.id).toBe('cookie-settings-link');
  });

  it('text and the on-state keep 4.5:1 on the surface in both themes', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const p = palette[scheme];
      for (const fg of [p.text, p.textSecondary, p.brand]) {
        expect(contrast(fg, p.surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
