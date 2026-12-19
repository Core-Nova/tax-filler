// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Text } from 'react-native';
import { useInterviewStep } from '../src/features/questionnaire/hooks/useInterviewStep';
import { forgetCase, putHandoff } from '../src/features/questionnaire/model/stepMemory';
import type { InterviewResponse } from '../src/interview/types';
import { renderDom } from './dom';

/**
 * R09: after an answer the server's next step is handed to the next address. That screen shows it in
 * its first render (no spinner frame) and does not ask the server again; renders are counted.
 */

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router }));

function reply(key: string): InterviewResponse {
  return {
    case: { id: 'c1', taxYear: 2026, currency: 'EUR', status: 'in_progress', version: 3 },
    step: {
      schemaVersion: 1,
      question: { key, block: 'b', type: 'TEXT', text: { bg: key, en: key } },
      done: false,
      progress: { answered: 1, total: 3 },
      blocks: [],
    },
    currentValue: null,
    answers: {},
  };
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const seen: string[] = [];
function Probe({ routeKey }: { routeKey: string }) {
  const step = useInterviewStep(routeKey);
  const shown =
    step.load.status === 'ready' && step.data ? step.data.step.question?.key : 'loading';
  seen.push(String(shown));
  return <Text testID="shown">{String(shown)}</Text>;
}

describe('next question after an answer', () => {
  let stepCalls: string[];
  beforeEach(() => {
    forgetCase();
    seen.length = 0;
    stepCalls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/api/v1/bootstrap')) return new Response('{}', { status: 404 }); // older BFF: /me instead
        if (url.endsWith('/api/v1/me')) return json({ id: 'u1', roles: [], via: 'cookie' });
        if (url.endsWith('/api/v1/flags')) return json({ flags: {}, revision: 1 });
        if (url.endsWith('/api/v1/cases')) return json(reply('Q2').case);
        if (url.includes('/interview')) stepCalls.push(url);
        return json(reply('Q2'));
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    forgetCase();
  });

  it('renders from the first render without a loading frame or a request', async () => {
    putHandoff(reply('Q2'));
    renderDom(<Probe routeKey="Q2" />);
    expect(seen[0]).toBe('Q2');
    await screen.findByText('Q2');
    // let the sign-in settle and the load effect run
    await vi.waitFor(() => expect(seen.length).toBeGreaterThan(1));
    // test-quality: allow-sleep proving that no late request or loading frame comes needs a short quiet window
    await new Promise((r) => setTimeout(r, 50));
    expect(seen).not.toContain('loading');
    expect(stepCalls).toEqual([]);
    // render budget: first paint plus the auth and flag settling, no storm
    expect(seen.length).toBeLessThanOrEqual(6);
  });

  it('without a handed-over step it shows loading first and asks the server once', async () => {
    renderDom(<Probe routeKey="Q2" />);
    expect(seen[0]).toBe('loading');
    await screen.findByText('Q2');
    expect(stepCalls.length).toBe(1);
  });
});
