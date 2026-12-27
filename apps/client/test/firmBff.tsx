import type { FirmMe } from '@taxfiller/api-types';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { me } from './firmFixtures';

export interface BffCall {
  method: string;
  path: string;
  body: unknown;
  key: string | null;
}

/** A refusal of the BFF: a problem body with its code. */
export class Refusal {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {}
}

function answerOf(answer: unknown, method: string): Response {
  if (answer instanceof Refusal) {
    const { status, code } = answer;
    return new Response(JSON.stringify({ type: 'x', title: 'Refused', status, code }), {
      status,
      headers: { 'content-type': 'application/problem+json' },
    });
  }
  return new Response(JSON.stringify(answer), {
    status: method === 'POST' ? 201 : 200,
    headers: { 'content-type': 'application/json' },
  });
}

const NOT_FOUND = new Refusal(404, 'not_found');

/**
 * A stand-in for the BFF under `fetch`, for the parts that read through the shared `Api`: `answers` by `METHOD /path` with
 * its query, 404 for the rest. The map is read at each call, so a test may change an answer between two of them.
 */
export function fakeBff(answers: Record<string, unknown>): BffCall[] {
  const calls: BffCall[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const key = new Headers(init.headers).get('idempotency-key');
    calls.push({ method, path, body, key });
    return Promise.resolve(answerOf(answers[`${method} ${path}`] ?? NOT_FOUND, method));
  });
  return calls;
}

/** Renders a firm part over `fakeBff` and the given `FirmApi`. */
export function renderFirmOverBff(ui: ReactElement, api: FirmApi, member: FirmMe = me()) {
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={member} api={api}>
        {ui}
      </FirmProvider>
    </PlatformProvider>,
  );
}
