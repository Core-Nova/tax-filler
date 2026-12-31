// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ApiError } from '../src/api/client';
import { JourneyApiContext, type JourneyApi } from '../src/features/journey/api/journeyApi';
import { NewsConsentSection } from '../src/features/journey/components/NewsConsentSection';
import { PoaListScreen, PoaScreen } from '../src/features/journey/components/PoaScreens';
import { canApprovePoa, stepPath } from '../src/features/journey/model/journey';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { HomeScreen } from '../src/features/portal/components/HomeScreen';
import { targetOf } from '../src/features/portal/model/todos';
import type { PortalEntity } from '../src/features/portal/model/types';
import { entity, fakePortalApi, homeOf, renderPortal, todo } from './portalFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const HASH = 'a'.repeat(64);
const TEXT = {
  version: '2027-01',
  governs: 'bg',
  bg: 'Примерен пълен текст',
  en: 'Example full text',
};
const APPROVAL = {
  signerName: 'Иван Тестов',
  approvedAt: '2026-12-09T10:00:00Z',
  withFullText: true,
  textVersion: '2027-01',
  contentHash: HASH,
  current: true,
};
const click = (id: string) => {
  fireEvent.click(dom.getByTestId(id));
};
const type = (id: string, value: string) => {
  fireEvent.change(dom.getByTestId(id), { target: { value } });
};
const approveButton = () => dom.getByTestId<HTMLButtonElement>('poa-approve');
const problem = (status: number, code: string) => new ApiError(status, code);

type Mocks = { [K in keyof JourneyApi]: Mock };
const never = () => vi.fn(() => Promise.reject(new Error('not faked')));
function fakeJourney(over: Partial<Mocks> = {}): Mocks {
  return {
    journey: never(),
    poas: never(),
    approvePoa: never(),
    withdrawPoa: never(),
    poaCopy: never(),
    newsConsent: never(),
    decideNews: never(),
    ...over,
  };
}
const poa = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  clientId: 'c1',
  scope: 'tax_authority',
  holderKind: 'firm',
  status: 'signing',
  text: TEXT,
  contentHash: HASH,
  approval: null,
  withdrawnAt: null,
  canApprove: true,
  canWithdraw: false,
  ...over,
});
const journey = (over: Record<string, unknown> = {}) => ({
  clientId: 'c1',
  taxYear: 2026,
  steps: [
    { key: 'questionnaire', state: 'current' },
    { key: 'documents', state: 'unavailable' },
    { key: 'signatures', state: 'waiting' },
    { key: 'return', state: 'unavailable' },
    { key: 'payment', state: 'todo' },
  ],
  waiting: [],
  firmDoing: null,
  ...over,
});
/** Ana is one private person: the journey is her Home. */
const person = (): PortalEntity => ({ ...entity('Ana'), kind: 'person' });
const withApi = (
  api: Mocks,
  ui: ReturnType<typeof createElement>,
  entities: PortalEntity[] = [person()],
) =>
  renderPortal(
    createElement(JourneyApiContext.Provider, { value: api as unknown as JourneyApi }, ui),
    fakePortalApi({ home: vi.fn().mockResolvedValue(homeOf([todo({ kind: 'pay', id: 't1' })])) }),
    entities,
  );

beforeEach(() => {
  router.push.mockClear();
  setFlagOverride('portal.journey', true);
});
afterEach(() => {
  setFlagOverride('portal.journey', undefined);
});

describe('the Home of a private person', () => {
  it('flag off: the old to-do list, no journey read', async () => {
    setFlagOverride('portal.journey', false);
    const api = fakeJourney();
    withApi(api, createElement(HomeScreen));
    await dom.findByTestId('home-list');
    expect(dom.queryByTestId('journey-home')).toBeNull();
    expect(api.journey).not.toHaveBeenCalled();
  });

  it('shows the five steps with their states, the unavailable ones in words', async () => {
    const api = fakeJourney({ journey: vi.fn().mockResolvedValue(journey()) });
    withApi(api, createElement(HomeScreen));
    await dom.findByTestId('journey-steps');
    expect(dom.getByTestId('journey-steps').getAttribute('role')).toBe('list');
    expect(dom.getByTestId('journey-state-questionnaire').textContent).toBe('сега');
    expect(dom.getByTestId('journey-state-documents').textContent).toBe('още не е налично');
    expect(dom.getByTestId('journey-state-signatures').textContent).toBe('чака фирмата');
    expect(dom.queryByTestId('journey-open-documents')).toBeNull();
    expect(dom.queryByTestId('journey-home')?.querySelectorAll('h1').length).toBe(0);
  });

  it('shows the first task, what the firm is doing, and opens the task', async () => {
    const first = { kind: 'questionnaire', id: 'q1', title: 'Попълни въпросника' };
    const api = fakeJourney({
      journey: vi
        .fn()
        .mockResolvedValue(
          journey({ first, firmDoing: { key: 'filing', text: 'Подаваме декларацията ти.' } }),
        ),
    });
    withApi(api, createElement(HomeScreen));
    await dom.findByTestId('journey-first');
    expect(dom.getByTestId('journey-firm-doing').textContent).toBe('Подаваме декларацията ти.');
    click('journey-first-action');
    expect(router.push).toHaveBeenCalledWith('/portal/return/questionnaire');
  });

  it('a power of attorney task opens the signing page', async () => {
    const first = { kind: 'poa', id: 'p1', title: 'Пълномощно' };
    const api = fakeJourney({ journey: vi.fn().mockResolvedValue(journey({ first })) });
    withApi(api, createElement(HomeScreen));
    await dom.findByTestId('journey-first');
    click('journey-first-action');
    expect(router.push).toHaveBeenCalledWith('/portal/poas/p1');
  });

  it('one person has no entity or client switcher', async () => {
    const api = fakeJourney({ journey: vi.fn().mockResolvedValue(journey()) });
    withApi(api, createElement(HomeScreen));
    await dom.findByTestId('journey-home');
    expect(dom.queryByTestId('portal-entity-picker')).toBeNull();
    expect(dom.queryByTestId('client-picker')).toBeNull();
  });

  it('a journey that cannot be read leaves the old list', async () => {
    const api = fakeJourney({ journey: vi.fn().mockRejectedValue(problem(404, 'not_found')) });
    withApi(api, createElement(HomeScreen));
    await dom.findByTestId('home-list');
    expect(dom.queryByTestId('journey-home')).toBeNull();
  });

  it('a part that did not answer is named with a retry', async () => {
    const api = fakeJourney({
      journey: vi.fn().mockResolvedValue(journey({ partial: ['signatures'] })),
    });
    withApi(api, createElement(HomeScreen));
    expect((await dom.findByTestId('partial-signatures')).getAttribute('role')).toBe('alert');
  });

  it('the questionnaire to-do of the old list opens the questionnaire', async () => {
    setFlagOverride('portal.journey', false);
    expect(targetOf(todo({ kind: 'questionnaire', id: 'q' }))).toBe('questionnaire');
    const home = homeOf([todo({ kind: 'questionnaire', id: 'q1' })]);
    renderPortal(
      createElement(HomeScreen),
      fakePortalApi({ home: vi.fn().mockResolvedValue(home) }),
    );
    await dom.findByTestId('todo-action-q1');
    click('todo-action-q1');
    expect(router.push).toHaveBeenCalledWith('/portal/return/questionnaire');
  });

  it('the steps lead to their screens, never while waiting or unavailable', () => {
    expect(stepPath({ key: 'questionnaire', state: 'current' })).toBe(
      '/portal/return/questionnaire',
    );
    expect(stepPath({ key: 'documents', state: 'unavailable' })).toBeUndefined();
    expect(stepPath({ key: 'signatures', state: 'waiting' })).toBeUndefined();
  });
});

describe('powers of attorney', () => {
  it('flag off: both screens go back home', () => {
    setFlagOverride('portal.journey', false);
    const api = fakeJourney();
    const first = withApi(api, createElement(PoaListScreen));
    expect(dom.getByTestId('redirect')).toBeTruthy();
    first.unmount();
    withApi(api, createElement(PoaScreen, { id: 'p1' }));
    expect(dom.getByTestId('redirect')).toBeTruthy();
  });

  it('lists them and opens one', async () => {
    const api = fakeJourney({ poas: vi.fn().mockResolvedValue({ items: [poa()] }) });
    withApi(api, createElement(PoaListScreen));
    await dom.findByTestId('poa-list');
    click('poa-p1');
    expect(router.push).toHaveBeenCalledWith('/portal/poas/p1');
  });

  it('an empty list says so', async () => {
    withApi(
      fakeJourney({ poas: vi.fn().mockResolvedValue({ items: [] }) }),
      createElement(PoaListScreen),
    );
    expect(await dom.findByTestId('poa-empty')).toBeTruthy();
  });

  it('shows the whole text before the approval, starts unticked, then approves what was shown', async () => {
    const approved = poa({ approval: APPROVAL, canApprove: false, canWithdraw: true });
    const api = fakeJourney({
      poas: vi.fn().mockResolvedValue({ items: [poa()] }),
      approvePoa: vi.fn().mockResolvedValue(approved),
    });
    withApi(api, createElement(PoaScreen, { id: 'p1' }));
    await dom.findByTestId('poa-form');
    expect(dom.getByTestId('poa-text').textContent).toBe(TEXT.bg);
    expect(dom.getByTestId('poa-note').textContent).toContain('още не е подпис пред НАП');
    expect(approveButton().textContent).toBe('Одобрявам текста');
    expect(dom.getByTestId('poa-consent').getAttribute('aria-checked')).toBe('false');
    expect(approveButton().disabled).toBe(true);
    type('poa-signer-name', 'И');
    click('poa-consent');
    expect(approveButton().disabled).toBe(true);
    type('poa-signer-name', 'Иван Тестов');
    click('poa-approve');
    await waitFor(() => {
      expect(api.approvePoa).toHaveBeenCalledWith('p1', {
        consent: true,
        signerName: 'Иван Тестов',
        contentHash: HASH,
      });
    });
    expect((await dom.findByTestId('poa-approved')).textContent).toContain('Иван Тестов');
    expect(dom.queryByTestId('poa-form')).toBeNull();
    expect(dom.getByTestId('poa-status').textContent).toBe('одобрено, чака подпис');
    expect(dom.getByTestId('poa-copy')).toBeTruthy();
    expect(dom.getByTestId('poa-withdraw')).toBeTruthy();
  });

  it('withdraws only after saying what it means', async () => {
    const live = poa({ approval: APPROVAL, canApprove: false, canWithdraw: true });
    const gone = poa({
      status: 'revoked',
      approval: APPROVAL,
      withdrawnAt: '2026-12-10T10:00:00Z',
      canApprove: false,
    });
    const api = fakeJourney({
      poas: vi.fn().mockResolvedValue({ items: [live] }),
      withdrawPoa: vi.fn().mockResolvedValue(gone),
    });
    withApi(api, createElement(PoaScreen, { id: 'p1' }));
    await dom.findByTestId('poa-withdraw');
    click('poa-withdraw');
    expect(api.withdrawPoa).not.toHaveBeenCalled();
    click('poa-withdraw-yes');
    expect(await dom.findByTestId('poa-withdrawn')).toBeTruthy();
    expect(dom.getByTestId('poa-status').textContent).toBe('оттеглено');
    expect(dom.queryByTestId('poa-withdraw')).toBeNull();
  });
});

describe('a text that changed, and an old approval', () => {
  it('content_changed reads the text again and asks again, unticked', async () => {
    const api = fakeJourney({
      poas: vi
        .fn()
        .mockResolvedValueOnce({ items: [poa()] })
        .mockResolvedValue({
          items: [poa({ text: { ...TEXT, bg: 'Нов текст' }, contentHash: 'b'.repeat(64) })],
        }),
      approvePoa: vi.fn().mockRejectedValue(problem(409, 'content_changed')),
    });
    withApi(api, createElement(PoaScreen, { id: 'p1' }));
    await dom.findByTestId('poa-form');
    type('poa-signer-name', 'Иван Тестов');
    click('poa-consent');
    click('poa-approve');
    const alert = await dom.findByTestId('poa-problem');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('променен');
    await waitFor(() => {
      expect(dom.getByTestId('poa-text').textContent).toBe('Нов текст');
    });
    expect(dom.getByTestId('poa-consent').getAttribute('aria-checked')).toBe('false');
  });

  it('says when the full text of an old approval was not kept, and an unknown one is missing', async () => {
    const old = poa({
      status: 'active',
      canApprove: false,
      approval: { ...APPROVAL, withFullText: false, textVersion: null, contentHash: null },
    });
    const api = fakeJourney({ poas: vi.fn().mockResolvedValue({ items: [old] }) });
    const first = withApi(api, createElement(PoaScreen, { id: 'p1' }));
    expect((await dom.findByTestId('poa-no-full-text')).textContent).toContain('не е запазен');
    expect(dom.queryByTestId('poa-copy')).toBeNull();
    expect(dom.queryByTestId('poa-form')).toBeNull();
    first.unmount();
    withApi(api, createElement(PoaScreen, { id: 'nope' }));
    await dom.findByTestId('poa-missing');
  });

  it('the rule: tick, 2 to 120 characters and a hash', () => {
    expect(canApprovePoa('Иван', true, HASH)).toBe(true);
    expect(canApprovePoa('Иван', false, HASH)).toBe(false);
    expect(canApprovePoa(' И ', true, HASH)).toBe(false);
    expect(canApprovePoa('Иван', true, '')).toBe(false);
  });
});

const consent = (decision: string | null) => ({
  decision,
  textVersion: 'v1',
  decidedAt: '2026-12-01T10:00:00Z',
});

describe('news consent on the account', () => {
  it('flag off: nothing, and nothing is read', () => {
    setFlagOverride('portal.journey', false);
    const api = fakeJourney();
    withApi(api, createElement(NewsConsentSection));
    expect(dom.queryByTestId('news-consent')).toBeNull();
    expect(api.newsConsent).not.toHaveBeenCalled();
  });

  it('withdraws a given consent and shows the new state', async () => {
    const api = fakeJourney({
      newsConsent: vi.fn().mockResolvedValue(consent('given')),
      decideNews: vi.fn().mockResolvedValue(consent('withdrawn')),
    });
    withApi(api, createElement(NewsConsentSection));
    await dom.findByTestId('news-consent');
    expect(dom.getByTestId('news-state').textContent).toContain('Получаваш новини');
    click('news-change');
    await waitFor(() => {
      expect(api.decideNews).toHaveBeenCalledWith('withdrawn', undefined);
    });
    await waitFor(() => {
      expect(dom.getByTestId('news-state').textContent).toContain('Не получаваш');
    });
  });

  it('a failed save is an alert; a failed read shows nothing', async () => {
    const api = fakeJourney({
      newsConsent: vi.fn().mockResolvedValue(consent(null)),
      decideNews: vi.fn().mockRejectedValue(problem(502, 'bad_gateway')),
    });
    const first = withApi(api, createElement(NewsConsentSection));
    await dom.findByTestId('news-consent');
    click('news-change');
    expect((await dom.findByTestId('news-error')).getAttribute('role')).toBe('alert');
    first.unmount();
    withApi(
      fakeJourney({ newsConsent: vi.fn().mockRejectedValue(problem(404, 'not_found')) }),
      createElement(NewsConsentSection),
    );
    await waitFor(() => {
      expect(dom.queryByTestId('news-consent')).toBeNull();
    });
  });
});

describe('the Home of a company client', () => {
  it('keeps the to-do list with the journey flag on, without reading the journey', async () => {
    const api = fakeJourney({ journey: vi.fn().mockResolvedValue(journey()) });
    withApi(api, createElement(HomeScreen), [entity('Sample Trade EOOD')]);
    await dom.findByTestId('home-list');
    expect(dom.queryByTestId('journey-home')).toBeNull();
    expect(api.journey).not.toHaveBeenCalled();
  });
});
