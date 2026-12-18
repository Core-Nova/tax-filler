// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DocumentsScreen from '../src/app/documents/index';
import { handoffCodeFrom, redeemHandoffCase } from '../src/documents/handoff';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { ApiError } from '../src/api/client';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';

const params = vi.hoisted(() => ({ current: {} as Record<string, string> }));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => params.current,
}));

const CODE = 'hand-off-code-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const HANDED = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
const OWN = '99999999-5b7d-4e8a-9c21-7d4e5f6a8b90';

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: { key: string; url: string; body: unknown }[];

beforeEach(() => {
  calls = [];
  params.current = { handoff: CODE };
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'POST /api/v1/handoff/redeem': { status: 200, body: { caseId: HANDED } },
    'POST /api/v1/cases': { status: 201, body: { id: OWN } },
    [`GET /api/v1/cases/${HANDED}/documents`]: {
      status: 200,
      body: { required: [], documents: [] },
    },
    [`GET /api/v1/cases/${OWN}/documents`]: { status: 200, body: { required: [], documents: [] } },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({ key, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});
afterEach(() => setFlagOverride('documents.qr_handoff', undefined));

const called = (key: string) => calls.filter((c) => c.key === key);

describe('the /documents?handoff= link (QR hand-off, phone side)', () => {
  it("trades the code in the body for the case and opens that case's upload", async () => {
    setFlagOverride('documents.qr_handoff', true);
    renderDom(
      <PlatformProvider adapters={createFakePlatform()}>
        <DocumentsScreen />
      </PlatformProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('documents-handoff')).toBeTruthy());
    await waitFor(() => expect(called(`GET /api/v1/cases/${HANDED}/documents`)).toHaveLength(1));
    const [redeemed] = called('POST /api/v1/handoff/redeem');
    expect(redeemed!.body).toEqual({ code: CODE });
    expect(redeemed!.url).not.toContain(CODE);
    expect(called('POST /api/v1/cases')).toHaveLength(0);
    expect(called('POST /api/v1/handoff/redeem')).toHaveLength(1);
  });

  it("shows why a code does not work and falls back to the person's own return", async () => {
    setFlagOverride('documents.qr_handoff', true);
    replies['POST /api/v1/handoff/redeem'] = { status: 404, body: { code: 'handoff_not_found' } };
    renderDom(
      <PlatformProvider adapters={createFakePlatform()}>
        <DocumentsScreen />
      </PlatformProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('documents-error')).toBeTruthy());
    expect(screen.getByTestId('documents-error').textContent).toContain('Този код не работи');
    await waitFor(() => expect(called(`GET /api/v1/cases/${OWN}/documents`)).toHaveLength(1));
  });

  it('ignores the code while the flag is off', async () => {
    setFlagOverride('documents.qr_handoff', false);
    renderDom(
      <PlatformProvider adapters={createFakePlatform()}>
        <DocumentsScreen />
      </PlatformProvider>,
    );
    await waitFor(() => expect(called(`GET /api/v1/cases/${OWN}/documents`)).toHaveLength(1));
    expect(called('POST /api/v1/handoff/redeem')).toHaveLength(0);
    expect(screen.queryByTestId('documents-handoff')).toBeNull();
  });
});

describe('hand-off code helpers', () => {
  it('accepts only values shaped like a code', () => {
    expect(handoffCodeFrom(` ${CODE} `)).toBe(CODE);
    expect(handoffCodeFrom([CODE, 'x'])).toBe(CODE);
    for (const bad of [
      undefined,
      '',
      'short',
      'a b c d e f g',
      '../../etc/passwd',
      'x'.repeat(201),
    ])
      expect(handoffCodeFrom(bad)).toBeUndefined();
  });

  it('returns a failure as its problem code and never throws', async () => {
    const failing = {
      redeemHandoff: async () => {
        throw new ApiError(404, 'handoff_not_found');
      },
    };
    expect(await redeemHandoffCase(failing, CODE)).toEqual({
      ok: false,
      code: 'handoff_not_found',
    });
    const broken = {
      redeemHandoff: async () => {
        throw new Error('network');
      },
    };
    expect(await redeemHandoffCase(broken, CODE)).toEqual({ ok: false, code: 'generic' });
    const fine = { redeemHandoff: async () => ({ caseId: HANDED }) };
    expect(await redeemHandoffCase(fine, CODE)).toEqual({ ok: true, caseId: HANDED });
  });
});
