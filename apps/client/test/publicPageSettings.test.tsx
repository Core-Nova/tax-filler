// @vitest-environment jsdom
import type { RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ApiError } from '../src/api/client';
import type { PublicPageSettingsApi } from '../src/features/publicPageSettings/api/publicPageSettingsApi';
import { IndividualProposalCard, PublicPageCard } from '../src/features/publicPageSettings';
import type { PublicPage } from '../src/features/publicPageSettings/model/publicPage';
import {
  formOf,
  localProblem,
  problemKey,
  toggled,
  updateOf,
} from '../src/features/publicPageSettings/model/publicPage';
import { ReferralCard } from '../src/features/firm/components/CrmCards';
import { REFERRAL_SOURCES } from '../src/features/firm/model/crm';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { copy } from '../src/i18n/copy';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

type Mocks = { [K in keyof PublicPageSettingsApi]: Mock };
const never = () => vi.fn(() => Promise.reject(new Error('not faked')));
const fakePage = (over: Partial<Mocks> = {}): Mocks => ({
  read: never(),
  save: never(),
  individualProposal: never(),
  ...over,
});
const problem = (status: number, code: string) => new ApiError(status, code);
const click = (id: string) => {
  fireEvent.click(dom.getByTestId(id));
};

const page = (over: Partial<PublicPage> = {}): PublicPage => ({
  enabled: false,
  slug: null,
  intro: {},
  howItWorks: {},
  serviceIds: [],
  leadOwnerId: null,
  notifyMemberIds: [],
  poaWithProposal: false,
  version: 0,
  privacyUrl: null,
  privacyText: {},
  served: false,
  missing: [],
  ...over,
});

const service = record({ type: 'service', data: { name: 'Annual return' } });
const owner = record({ type: 'member', data: { displayName: 'Sample Owner' } });
const listed = (type: string) => {
  const byType: Record<string, RecordEnvelope[]> = { services: [service], members: [owner] };
  return Promise.resolve({ items: byType[type] ?? [], nextCursor: null });
};
const firmApi = () => fakeApi({ list: vi.fn(listed) });
const manager = () => me({ permissions: ['firm.read', 'firm.manage', 'proposal.write'] });

beforeEach(() => {
  router.push.mockClear();
  setFlagOverride('portal.public_page', true);
});
afterEach(() => {
  setFlagOverride('portal.public_page', undefined);
});

describe('the settings card', () => {
  it('flag off: nothing is shown and nothing is read', () => {
    setFlagOverride('portal.public_page', false);
    const api = fakePage();
    renderFirm(createElement(PublicPageCard, { api }), firmApi(), manager());
    expect(dom.queryByTestId('public-page-settings')).toBeNull();
    expect(api.read).not.toHaveBeenCalled();
  });

  it('the firm has no page flag (404): the card stays hidden', async () => {
    const api = fakePage({ read: vi.fn().mockRejectedValue(problem(404, 'not_found')) });
    renderFirm(createElement(PublicPageCard, { api }), firmApi(), manager());
    await waitFor(() => {
      expect(api.read).toHaveBeenCalled();
    });
    expect(dom.queryByTestId('public-page-settings')).toBeNull();
    expect(dom.queryByTestId('pp-load-failed')).toBeNull();
  });

  it('saves the whole page; the first save (version 0) has no If-Match, and the answer is shown', async () => {
    const saved = page({ enabled: true, slug: 'my-firm', serviceIds: [service.id], version: 1 });
    const api = fakePage({
      read: vi.fn().mockResolvedValue(page()),
      save: vi.fn().mockResolvedValue(saved),
    });
    renderFirm(createElement(PublicPageCard, { api }), firmApi(), manager());
    await dom.findByTestId('public-page-settings');
    click('pp-enabled');
    fireEvent.change(dom.getByTestId('pp-slug'), { target: { value: 'my-firm' } });
    fireEvent.change(dom.getByTestId('pp-introEn'), { target: { value: 'Hello' } });
    click(`pp-service-${service.id}`);
    click('pp-poa');
    fireEvent.change(dom.getByTestId('pp-privacyBg'), { target: { value: 'Как пазим' } });
    click('pp-save');
    await dom.findByTestId('pp-saved');
    expect(api.save).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        slug: 'my-firm',
        serviceIds: [service.id],
        poaWithProposal: true,
        intro: { bg: '', en: 'Hello' },
        privacyUrl: null,
        privacyText: { bg: 'Как пазим', en: '' },
      }),
      0,
    );
  });

  it('an open page without an address, or with a bad one, is refused before sending', async () => {
    const api = fakePage({ read: vi.fn().mockResolvedValue(page({ enabled: true, version: 2 })) });
    renderFirm(createElement(PublicPageCard, { api }), firmApi(), manager());
    await dom.findByTestId('public-page-settings');
    click('pp-save');
    expect((await dom.findByTestId('pp-problem')).getAttribute('role')).toBe('alert');
    expect(dom.getByTestId('pp-problem').textContent).toContain('адрес');
    fireEvent.change(dom.getByTestId('pp-slug'), { target: { value: 'Bad Slug' } });
    click('pp-save');
    await waitFor(() => {
      expect(dom.getByTestId('pp-problem').textContent).toContain('3 до 40');
    });
    expect(api.save).not.toHaveBeenCalled();
  });

  it('an open page says what keeps it from being shown, and needs privacy information to save', async () => {
    const api = fakePage({
      read: vi
        .fn()
        .mockResolvedValue(
          page({ enabled: true, slug: 'my-firm', version: 2, missing: ['privacy', 'firm.phone'] }),
        ),
    });
    renderFirm(createElement(PublicPageCard, { api }), firmApi(), manager());
    const box = await dom.findByTestId('pp-not-served');
    expect(box.textContent).toContain('Телефон');
    click('pp-save');
    expect((await dom.findByTestId('pp-problem')).textContent).toContain('личните данни');
    expect(api.save).not.toHaveBeenCalled();
    fireEvent.change(dom.getByTestId('pp-privacyUrl'), { target: { value: 'http://a.test' } });
    click('pp-save');
    await waitFor(() => {
      expect(dom.getByTestId('pp-problem').textContent).toContain('https://');
    });
  });
});

describe('the settings card, refusals and rights', () => {
  it('a taken address is said plainly', async () => {
    const api = fakePage({
      read: vi.fn().mockResolvedValue(
        page({
          enabled: true,
          slug: 'taken',
          version: 2,
          privacyUrl: 'https://example.test/privacy',
        }),
      ),
      save: vi.fn().mockRejectedValue(problem(409, 'slug_taken')),
    });
    renderFirm(createElement(PublicPageCard, { api }), firmApi(), manager());
    await dom.findByTestId('public-page-settings');
    click('pp-save');
    expect((await dom.findByTestId('pp-problem')).textContent).toContain('зает');
    expect(api.save).toHaveBeenCalledWith(expect.anything(), 2);
  });

  it('a changed version (409) says so and "load" reads the stored page again', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(
        page({
          enabled: true,
          slug: 'a-page',
          version: 2,
          privacyUrl: 'https://example.test/privacy',
        }),
      )
      .mockResolvedValue(page({ enabled: true, slug: 'newer', version: 3 }));
    const api = fakePage({ read, save: vi.fn().mockRejectedValue(problem(409, 'record_changed')) });
    renderFirm(createElement(PublicPageCard, { api }), firmApi(), manager());
    await dom.findByTestId('public-page-settings');
    click('pp-save');
    await dom.findByTestId('pp-reload');
    expect(dom.getByTestId('pp-problem').textContent).toContain('промени');
    click('pp-reload');
    await waitFor(() => {
      expect(dom.getByTestId<HTMLInputElement>('pp-slug').value).toBe('newer');
    });
    expect(dom.queryByTestId('pp-problem')).toBeNull();
  });

  it('without firm.manage the page is read only', async () => {
    const api = fakePage({
      read: vi.fn().mockResolvedValue(page({ enabled: true, slug: 'x-y', version: 1 })),
    });
    renderFirm(createElement(PublicPageCard, { api }), firmApi(), me());
    await dom.findByTestId('public-page-settings');
    expect(dom.getByTestId('pp-readonly')).toBeTruthy();
    expect(dom.queryByTestId('pp-save')).toBeNull();
    expect(dom.getByTestId<HTMLInputElement>('pp-slug').readOnly).toBe(true);
  });
});

describe('the page model', () => {
  it('sends the whole page, empty texts and an empty owner as nothing', () => {
    const form = formOf(page({ slug: 'my-firm' }));
    expect(updateOf({ ...form, leadOwnerId: '', slug: ' ' })).toMatchObject({
      slug: null,
      leadOwnerId: null,
      intro: { bg: '', en: '' },
    });
    expect(localProblem({ ...form, slug: 'ab' })).toBe('slug_invalid');
    expect(localProblem({ ...form, slug: '' })).toBeNull();
    expect(problemKey('weird')).toBe('generic');
    expect(toggled(['a'], 'a')).toEqual([]);
    const kept = formOf(page({ privacyUrl: 'https://a.test', privacyText: { en: 'Text' } }));
    expect(updateOf(kept)).toMatchObject({
      privacyUrl: 'https://a.test',
      privacyText: { bg: '', en: 'Text' },
    });
  });
});

const selfSignup = (referralSource: string, over: Partial<RecordEnvelope> = {}) =>
  record({ type: 'client', data: { name: 'Sample Person', referralSource }, ...over });

function mount(api: Mocks, client: RecordEnvelope, permissions = ['firm.read', 'proposal.write']) {
  renderFirm(
    createElement(IndividualProposalCard, { clientId: client.id, api }),
    fakeApi({ get: vi.fn().mockResolvedValue(client) as never }),
    me({ permissions }),
  );
}

describe('the individual proposal', () => {
  it('is offered for a self sign-up prospect, drafts for the year and opens the proposal', async () => {
    const draft = record({ type: 'proposal' });
    const api = fakePage({ individualProposal: vi.fn().mockResolvedValue(draft) });
    const client = selfSignup('self_signup');
    mount(api, client);
    await dom.findByTestId('client-individual-proposal');
    fireEvent.change(dom.getByTestId('pp-proposal-year'), { target: { value: '2026' } });
    click('pp-proposal-create');
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith(`/firm/record/proposals/${draft.id}`);
    });
    expect(api.individualProposal).toHaveBeenCalledWith(client.id, 2026);
  });

  it('is not offered for other clients, without the permission or with the flag off', async () => {
    const api = fakePage();
    mount(api, selfSignup('web'));
    await waitFor(() => {
      expect(dom.queryByTestId('client-individual-proposal')).toBeNull();
    });
    mount(api, selfSignup('self_signup'), ['firm.read']);
    setFlagOverride('portal.public_page', false);
    mount(api, selfSignup('self_signup'));
    expect(dom.queryByTestId('client-individual-proposal')).toBeNull();
  });

  it('a refusal and a bad year are shown as alerts', async () => {
    const api = fakePage({
      individualProposal: vi.fn().mockRejectedValue(problem(400, 'validation_failed')),
    });
    mount(api, selfSignup('self_signup'));
    await dom.findByTestId('client-individual-proposal');
    fireEvent.change(dom.getByTestId('pp-proposal-year'), { target: { value: '19' } });
    click('pp-proposal-create');
    expect((await dom.findByTestId('pp-proposal-problem')).textContent).toContain('2000');
    expect(api.individualProposal).not.toHaveBeenCalled();
    fireEvent.change(dom.getByTestId('pp-proposal-year'), { target: { value: '2026' } });
    click('pp-proposal-create');
    await waitFor(() => {
      expect(dom.getByTestId('pp-proposal-problem').textContent).toContain('услуга');
    });
    expect(dom.getByTestId('pp-proposal-problem').getAttribute('role')).toBe('alert');
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('the lead and client source', () => {
  it('"self sign-up (public page)" is a source with its own words in both languages', () => {
    expect(REFERRAL_SOURCES).toContain('self_signup');
    expect(copy('en', 'firm.referral.source.self_signup')).toBe('Signed up alone (public page)');
    expect(copy('bg', 'firm.referral.source.self_signup')).toContain('публична страница');
  });

  it('the client page shows it as the source', async () => {
    const client = record({
      type: 'client',
      data: { name: 'Sample Person', referralSource: 'self_signup' },
    });
    renderFirm(
      createElement(ReferralCard, { clientId: client.id }),
      fakeApi({ get: vi.fn().mockResolvedValue(client) as never }),
      me({ permissions: ['firm.read'] }),
    );
    expect((await dom.findByTestId('referral-read')).textContent).toContain('публична страница');
  });
});
