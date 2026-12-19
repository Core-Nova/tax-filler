// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePageViews } from '../../src/features/analytics/hooks/usePageViews';
import { allPurposes, buildRecord } from '../../src/features/cookieConsent/model/consent';
import {
  resetConsent,
  setConsentRecord,
} from '../../src/features/cookieConsent/model/consentStore';
import { setFlagOverride } from '../../src/features/flags/useFlag';

afterEach(() => {
  setFlagOverride('ops.product_analytics', undefined);
  resetConsent();
});

describe('page views on a phone (OP03)', () => {
  it('sends nothing even with the flag on, consent given and no privacy signal', () => {
    setFlagOverride('ops.product_analytics', true);
    setConsentRecord(buildRecord(allPurposes(true), () => new Date('2026-01-01T00:00:00Z')));
    const send = vi.fn<(route: string) => void>();
    // the phone build resolves usePageViews.native.ts, which takes no arguments and does nothing
    expect(usePageViews.length).toBe(0);
    const call = usePageViews as (...args: unknown[]) => void;
    const view = renderHook(({ at }: { at: string[] }) => call(at, send, { doNotTrack: null }), {
      initialProps: { at: ['documents', '[id]'] },
    });
    view.rerender({ at: ['history'] });
    expect(send).not.toHaveBeenCalled();
  });
});
