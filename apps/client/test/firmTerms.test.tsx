// @vitest-environment jsdom
// V46: a firm with a missing acceptance. A partner reads and accepts; the others are told a partner has to.
import type { FirmMe, LegalAcceptance } from '@taxfiller/api-types';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirmTermsCard } from '../src/features/firm/components/FirmTermsCard';
import { FirmTermsNotice } from '../src/features/firm/components/FirmTermsNotice';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import { accountantTermsMessages } from '../src/i18n/accountantTermsMessages';
import { renderDom } from './dom';
import { fakeApi, me, MEMBER, record } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const path = vi.hoisted(() => ({ current: '/firm' }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  usePathname: () => path.current,
}));

const PATH = '/api/firm/v1/firm/acceptances';
const ACCOUNT = '00000000-0000-4000-8000-0000000000b1';
const DOCUMENTS = ['accountant-terms', 'data-processing-addendum'];

const row = (document: string, over: Partial<LegalAcceptance> = {}): LegalAcceptance => ({
  document,
  currentVersion: '2026-12',
  effectiveDate: null,
  appliesOn: null,
  material: true,
  changes: {},
  acceptedVersion: null,
  acceptedAt: null,
  acceptedBy: null,
  requiresAcceptance: true,
  ...over,
});
const accepted = (document: string) =>
  row(document, {
    acceptedVersion: '2026-12',
    acceptedAt: '2026-12-31T10:00:00Z',
    acceptedBy: ACCOUNT,
    requiresAcceptance: false,
  });
const answer = (documents: LegalAcceptance[]) => ({
  requiresAcceptance: documents.some((d) => d.requiresAcceptance),
  documents,
});

let posted: unknown[];
let current: ReturnType<typeof answer>;
let postRefusal: string | null;
let version: string;

beforeEach(() => {
  posted = [];
  postRefusal = null;
  version = '2026-12';
  path.current = '/firm';
  router.push.mockClear();
  current = answer(DOCUMENTS.map((d) => row(d)));
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    Promise.resolve(answerTo(new URL(url).pathname, init)),
  );
});

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function answerTo(pathname: string, init?: RequestInit): Response {
  if (pathname.startsWith('/api/v1/legal/')) {
    const document = pathname.split('/').at(-1);
    return reply(200, { document, language: 'bg', version, effective: null, markdown: '# x' });
  }
  if (pathname === '/api/firm/v1/members') {
    const member = record({
      type: 'member',
      data: { userId: ACCOUNT, membershipId: MEMBER, displayName: 'Проба Партньор' },
    });
    return reply(200, { items: [member], nextCursor: null });
  }
  if (pathname !== PATH) return reply(401, {});
  if (init?.method !== 'POST') return reply(200, current);
  posted.push(JSON.parse(init.body as string));
  if (postRefusal) return reply(409, { code: postRefusal });
  current = answer(DOCUMENTS.map(accepted));
  return reply(200, current);
}

afterEach(() => vi.unstubAllGlobals());

const partner = me({ roles: ['partner'], permissions: ['firm.read', 'firm.manage'] });
const show = (ui: React.ReactElement, member: FirmMe) =>
  renderDom(
    <FirmProvider me={member} api={fakeApi()}>
      {ui}
    </FirmProvider>,
  );

describe('the notice in the firm workspace', () => {
  it('offers a partner the way to read and accept', async () => {
    show(<FirmTermsNotice />, partner);
    fireEvent.click(await screen.findByTestId('firm-terms-open'));
    expect(router.push).toHaveBeenCalledWith('/firm/settings/profile');
  });

  it('tells another member only that a partner has to accept', async () => {
    show(<FirmTermsNotice />, me());
    const notice = await screen.findByTestId('firm-terms-notice');
    expect(notice.textContent).toBe(accountantTermsMessages.bg['firm.terms.notice.member']);
    expect(screen.queryByTestId('firm-terms-open')).toBeNull();
  });

  it('shows nothing when nothing is missing', async () => {
    current = answer(DOCUMENTS.map(accepted));
    show(<FirmTermsNotice />, partner);
    await waitFor(() => {
      expect(screen.queryByTestId('firm-terms-notice')).toBeNull();
    });
  });
});

describe('the firm settings card', () => {
  it('has one unticked box per document, asks for both and sends the versions shown', async () => {
    show(<FirmTermsCard />, partner);
    for (const document of DOCUMENTS) {
      const box = await screen.findByTestId(`terms-accept-${document}`);
      expect(box.getAttribute('aria-checked')).toBe('false');
    }
    fireEvent.click(screen.getByTestId('terms-accept-accountant-terms'));
    fireEvent.click(screen.getByTestId('firm-terms-accept'));
    expect(await screen.findByTestId('terms-accept-data-processing-addendum-error')).toBeTruthy();
    expect(screen.queryByTestId('terms-accept-accountant-terms-error')).toBeNull();
    expect(posted).toEqual([]);
    fireEvent.click(screen.getByTestId('terms-accept-data-processing-addendum'));
    fireEvent.click(screen.getByTestId('firm-terms-accept'));
    expect(await screen.findByTestId('firm-terms-done')).toBeTruthy();
    expect(posted).toEqual([
      { acceptances: DOCUMENTS.map((document) => ({ document, version: '2026-12' })) },
    ]);
    await waitFor(() => {
      expect(screen.getByTestId('firm-terms-state-accountant-terms').textContent).toContain('теб');
    });
  });

  it('unticks and reads again after outdated_version', async () => {
    postRefusal = 'outdated_version';
    show(<FirmTermsCard />, partner);
    for (const document of DOCUMENTS) {
      fireEvent.click(await screen.findByTestId(`terms-accept-${document}`));
    }
    version = '2027-01';
    fireEvent.click(screen.getByTestId('firm-terms-accept'));
    expect(await screen.findByTestId('terms-outdated')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('terms-read-accountant-terms').textContent).toContain('2027-01');
    });
    expect(screen.getByTestId('terms-accept-accountant-terms').getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('shows who accepted which version and when, without boxes to a non-partner', async () => {
    current = answer(DOCUMENTS.map(accepted));
    show(<FirmTermsCard />, me({ memberId: 'other' }));
    await waitFor(() => {
      const text = screen.getByTestId('firm-terms-state-accountant-terms').textContent;
      expect(text).toContain('2026-12');
      expect(text).toContain('31');
      expect(text).toContain('Проба Партньор');
    });
    expect(screen.queryByTestId('terms-boxes')).toBeNull();
  });

  it('has the same keys in Bulgarian and English', () => {
    expect(Object.keys(accountantTermsMessages.en).toSorted((a, b) => a.localeCompare(b))).toEqual(
      Object.keys(accountantTermsMessages.bg).toSorted((a, b) => a.localeCompare(b)),
    );
  });
});
