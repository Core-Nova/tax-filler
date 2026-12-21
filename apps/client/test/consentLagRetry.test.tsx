// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { CONSENT_LAG } from '../src/features/account/model/consentLag';
import { useConsentLagRetry } from '../src/features/account/hooks/useConsentLagRetry';
import { renderDom } from './dom';

/** V39: the hook behind the retry; the delay runs on fake timers, nothing sleeps. */

const CONSENTS = '/api/v1/account/consents';
const purpose = (status: string) => ({
  purpose: 'health_data',
  currentVersion: '1',
  required: false,
  withdrawable: true,
  status,
  version: null,
  decidedAt: null,
  channel: null,
  requiresAcceptance: false,
  document: null,
  effectiveDate: null,
  material: false,
  changes: {},
});
const overview = (status: string) => ({
  requiresAcceptance: false,
  purposes: [purpose(status)],
  history: [],
});

let consentStatus: string;
let tries: number;
let refusals: number;

beforeEach(() => {
  consentStatus = 'given';
  tries = 0;
  refusals = 1;
  vi.stubGlobal('fetch', (url: string) => {
    const path = new URL(url).pathname;
    const body =
      path === '/api/v1/me'
        ? { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' }
        : overview(consentStatus);
    const status = path === '/api/v1/me' || path === CONSENTS ? 200 : 404;
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The save: refused `refusals` times, then accepted. */
function attempt(): Promise<string> {
  tries += 1;
  return tries <= refusals
    ? Promise.reject(new ApiError(403, 'health_consent_required'))
    : Promise.resolve('saved');
}

function Harness() {
  const retry = useConsentLagRetry();
  const [out, setOut] = useState('idle');
  return (
    <Pressable
      testID="go"
      onPress={() => {
        setOut('saving');
        retry(attempt).then(setOut, (e: unknown) => {
          setOut(e instanceof ApiError ? e.code : 'other');
        });
      }}
    >
      <Text testID="out">{out}</Text>
    </Pressable>
  );
}

/** Lets pending promises and `ms` of fake time pass. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function press() {
  renderDom(<Harness />);
  await screen.findByTestId('go');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  fireEvent.click(screen.getByTestId('go'));
  await pass(0);
}

describe('useConsentLagRetry', () => {
  it('saves again after the delay once identity confirms the consent', async () => {
    await press();
    expect(screen.getByTestId('out').textContent).toBe('saving');
    expect(tries).toBe(1);
    await pass(CONSENT_LAG.delayMs);
    expect(tries).toBe(2);
    expect(screen.getByTestId('out').textContent).toBe('saved');
  });

  it('does not repeat when the consent is not given', async () => {
    consentStatus = 'none';
    await press();
    expect(screen.getByTestId('out').textContent).toBe('health_consent_required');
    await pass(CONSENT_LAG.delayMs * 2);
    expect(tries).toBe(1);
  });

  it('shows the refusal when the tries run out', async () => {
    refusals = 99;
    await press();
    await pass(CONSENT_LAG.delayMs * CONSENT_LAG.tries);
    expect(tries).toBe(1 + CONSENT_LAG.tries);
    expect(screen.getByTestId('out').textContent).toBe('health_consent_required');
  });

  it('clears its timer and tries no more when the screen goes away', async () => {
    const view = renderDom(<Harness />);
    await screen.findByTestId('go');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const delays: number[] = [];
    const set = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
      delays.push(ms ?? 0);
      return set(fn, ms);
    }) as typeof setTimeout);
    const cleared = vi.spyOn(globalThis, 'clearTimeout');
    fireEvent.click(screen.getByTestId('go'));
    await pass(0);
    expect(delays).toContain(CONSENT_LAG.delayMs);
    view.unmount();
    expect(cleared).toHaveBeenCalled();
    await pass(CONSENT_LAG.delayMs * 2);
    expect(tries).toBe(1);
  });
});
