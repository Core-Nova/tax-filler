// @vitest-environment jsdom
// The notice in the app 14 days before a new version of the terms applies (terms 1.5, ЗЗП чл. 147б, ал. 1).
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TermsChangeNotice } from '../src/features/account/components/TermsChangeNotice';
import type { ConsentPurpose, Consents } from '../src/features/account/model/consents';
import { termsChangeOn } from '../src/features/account/model/termsNotice';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const nav = vi.hoisted(() => ({ path: '/' }));
vi.mock('expo-router', () => ({ useRouter: () => router, usePathname: () => nav.path }));

const terms = (over: Partial<ConsentPurpose> = {}): ConsentPurpose => ({
  purpose: 'terms',
  currentVersion: '2027-03',
  required: true,
  withdrawable: false,
  status: 'given',
  version: '2027-01',
  decidedAt: '2027-01-05T09:00:00Z',
  channel: 'web',
  requiresAcceptance: false,
  document: 'terms',
  effectiveDate: '2027-03-15',
  appliesOn: '2027-03-15',
  material: true,
  changes: { bg: 'Нов раздел за плащанията.', en: 'A new section on payments.' },
  ...over,
});
const consents = (...purposes: ConsentPurpose[]): Consents => ({
  requiresAcceptance: false,
  purposes,
  history: [],
});

const onTenth = (p: ConsentPurpose) => termsChangeOn(consents(p), '2027-03-10');

describe('when the notice is due', () => {
  it('from the 14th day before the day the version applies until a month after it', () => {
    expect(termsChangeOn(consents(terms()), '2027-02-28')).toBeNull();
    expect(termsChangeOn(consents(terms()), '2027-03-01')?.appliesOn).toBe('2027-03-15');
    expect(termsChangeOn(consents(terms()), '2027-03-15')).not.toBeNull();
    expect(termsChangeOn(consents(terms()), '2027-04-15')).not.toBeNull();
    expect(termsChangeOn(consents(terms()), '2027-04-16')).toBeNull();
  });

  it('names the later day of an account that was told late, and works with an answer without that field', () => {
    const late = terms({ appliesOn: '2027-03-20' });
    expect(termsChangeOn(consents(late), '2027-03-10')?.appliesOn).toBe('2027-03-20');
    const older = terms();
    delete older.appliesOn;
    expect(termsChangeOn(consents(older), '2027-03-10')?.appliesOn).toBe('2027-03-15');
  });

  it('also for a version that is not material; not for a draft, an accepted version or the privacy notice', () => {
    expect(onTenth(terms({ material: false }))).not.toBeNull();
    expect(onTenth(terms({ effectiveDate: null, appliesOn: null }))).toBeNull();
    expect(onTenth(terms({ version: '2027-03' }))).toBeNull();
    expect(onTenth(terms({ status: 'none', version: null }))).toBeNull();
    expect(onTenth(terms({ purpose: 'privacy', document: 'privacy' }))).toBeNull();
  });
});

describe('the notice', () => {
  let me: Record<string, unknown>;
  let answer: { status: number; body: unknown };
  let paths: string[];
  let sent: unknown[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-05T10:00:00Z') });
    paths = [];
    sent = [];
    nav.path = '/';
    router.push.mockClear();
    me = { id: 'u1', roles: ['TAX_USER'], tier: 'personal', via: 'cookie', csrfToken: 'csrf-1' };
    answer = { status: 200, body: consents(terms()) };
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (typeof init?.body === 'string') sent.push(JSON.parse(init.body));
      const { pathname } = new URL(url);
      paths.push(pathname);
      const replies: Record<string, { status: number; body: unknown }> = {
        '/api/v1/me': { status: 200, body: me },
        '/api/v1/account/consents': answer,
      };
      const r = replies[pathname] ?? { status: 404, body: { code: 'not_found' } };
      return Promise.resolve(
        new Response(JSON.stringify(r.body), {
          status: r.status,
          headers: { 'content-type': 'application/json' },
        }),
      );
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('names the day and what changes, links to the text, and closes', async () => {
    renderDom(<TermsChangeNotice />);
    await waitFor(() => {
      expect(screen.getByTestId('terms-notice')).toBeTruthy();
    });
    expect(screen.getByTestId('terms-notice-title').textContent).toContain('15 март 2027');
    expect(screen.getByTestId('terms-notice-changes').textContent).toBe(
      'Нов раздел за плащанията.',
    );
    fireEvent.click(screen.getByTestId('terms-notice-read'));
    expect(router.push).toHaveBeenCalledWith('/legal/terms');
    fireEvent.click(screen.getByTestId('terms-notice-close'));
    expect(screen.queryByTestId('terms-notice')).toBeNull();
  });

  it('offers accepting without asking for it, and goes away once accepted', async () => {
    renderDom(<TermsChangeNotice />);
    await waitFor(() => {
      expect(screen.getByTestId('terms-notice-accept')).toBeTruthy();
    });
    expect(screen.getByTestId('terms-notice-rights').textContent).toContain(
      'ползваш услугата, без да приемаш новите',
    );
    answer = { status: 200, body: consents(terms({ version: '2027-03' })) };
    fireEvent.click(screen.getByTestId('terms-notice-accept'));
    await waitFor(() => {
      expect(screen.queryByTestId('terms-notice')).toBeNull();
    });
    expect(sent).toEqual([{ purpose: 'terms', version: '2027-03', decision: 'given' }]);
  });

  it('says so when accepting fails, and stays', async () => {
    renderDom(<TermsChangeNotice />);
    await waitFor(() => {
      expect(screen.getByTestId('terms-notice-accept')).toBeTruthy();
    });
    answer = { status: 409, body: { code: 'outdated_version' } };
    fireEvent.click(screen.getByTestId('terms-notice-accept'));
    await waitFor(() => {
      expect(screen.getByTestId('terms-notice-error')).toBeTruthy();
    });
  });

  it('has nothing to accept for a version that is not material', async () => {
    answer = { status: 200, body: consents(terms({ material: false })) };
    renderDom(<TermsChangeNotice />);
    await waitFor(() => {
      expect(screen.getByTestId('terms-notice')).toBeTruthy();
    });
    expect(screen.queryByTestId('terms-notice-accept')).toBeNull();
  });

  it('points to the text when no summary is written', async () => {
    answer = { status: 200, body: consents(terms({ changes: {} })) };
    renderDom(<TermsChangeNotice />);
    await waitFor(() => {
      expect(screen.getByTestId('terms-notice')).toBeTruthy();
    });
    expect(screen.getByTestId('terms-notice-changes').textContent).toContain('Прочети новия текст');
  });

  it('stays away from the screen that asks for acceptance', async () => {
    nav.path = '/updated-terms';
    renderDom(<TermsChangeNotice />);
    await waitFor(() => {
      expect(paths).toContain('/api/v1/account/consents');
    });
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('terms-notice')).toBeNull();
  });

  it('asks nothing while someone acts for a client: the consents are the owner’s own', async () => {
    me = { ...me, acting: { kind: 'grant', grantId: 'g1' } };
    renderDom(<TermsChangeNotice />);
    await waitFor(() => {
      expect(paths).toContain('/api/v1/me');
    });
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 20));
    expect(paths).not.toContain('/api/v1/account/consents');
  });
});
