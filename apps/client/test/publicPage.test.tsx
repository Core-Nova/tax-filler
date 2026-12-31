// @vitest-environment jsdom
import { fireEvent, render, screen as dom, waitFor } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ApiError } from '../src/api/client';
import type { PublicPageApi } from '../src/features/publicPage/api/publicPageApi';
import {
  JoinByIdScreen,
  JoinScreen,
  PublicPageScreen,
  SignUpScreen,
} from '../src/features/publicPage';
import {
  feeText,
  formProblem,
  isSlug,
  pageText,
  waitMinutes,
  EMPTY_FORM,
  type PublicFirmPage,
} from '../src/features/publicPage/model/publicPage';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { Providers } from '../src/providers';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const click = (id: string) => {
  fireEvent.click(dom.getByTestId(id));
};
const type = (id: string, value: string) => {
  fireEvent.change(dom.getByTestId(id), { target: { value } });
};
const problem = (status: number, code: string, retryAfterMs?: number) => {
  const error = new ApiError(status, code);
  if (retryAfterMs) error.retryAfterMs = retryAfterMs;
  return error;
};

const page = (over: Partial<PublicFirmPage> = {}): PublicFirmPage => ({
  firmId: '00000000-0000-4000-8000-0000000000f1',
  name: 'Test Firm',
  logoUrl: 'https://example.test/logo.png',
  accent: '#224466',
  intro: { bg: 'Здравей', en: 'Hello there' },
  howItWorks: { bg: 'Отговаряш на въпроси', en: 'You answer questions' },
  services: [
    {
      key: 'declaration',
      name: 'Annual return',
      description: 'Form 2001',
      recurrence: 'yearly',
      feeFrom: { amount: '120.50', currency: 'EUR' },
      vatRate: '20',
    },
    {
      key: 'advice',
      name: 'Advice',
      description: null,
      recurrence: 'none',
      feeFrom: null,
      vatRate: null,
    },
  ],
  signUpOpen: true,
  pageVersion: 3,
  trader: {
    name: 'Test Firm Ltd',
    seat: 'Example City',
    address: '1 Example Street',
    phone: '+359 2 000 000',
    email: 'office@example.test',
    registerEntry: 'Commercial register 000000000',
    vatRegistered: true,
    vatNumber: 'BG000000000',
  },
  privacyUrl: 'https://example.test/privacy',
  privacyText: { bg: 'Пазим данните ти.' },
  ...over,
});

type Mocks = { [K in keyof PublicPageApi]: Mock };
const fakeApi = (over: Partial<Mocks> = {}): Mocks => ({
  page: vi.fn().mockResolvedValue(page()),
  signUp: vi.fn().mockResolvedValue(undefined),
  join: vi.fn().mockResolvedValue(undefined),
  slugOf: vi.fn().mockResolvedValue({ slug: 'test-firm' }),
  ...over,
});

const SLUG = 'test-firm';

function show(ui: ReactElement) {
  return renderDom(ui);
}

beforeEach(() => {
  router.push.mockClear();
  router.replace.mockClear();
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status: 401 })));
  setFlagOverride('portal.public_page', true);
});
afterEach(() => {
  setFlagOverride('portal.public_page', undefined);
  vi.unstubAllGlobals();
});

describe('the flag and a missing page', () => {
  it('flag off: every screen says there is no such page and asks for nothing', () => {
    setFlagOverride('portal.public_page', false);
    const api = fakeApi();
    for (const Screen of [PublicPageScreen, SignUpScreen, JoinScreen]) {
      const view = show(createElement(Screen, { slug: SLUG, api }));
      expect(dom.getByTestId('pub-missing')).toBeTruthy();
      view.unmount();
    }
    expect(api.page).not.toHaveBeenCalled();
  });

  it('a 404 (unknown address or closed page) reads as no such page; a bad address is not asked', async () => {
    const api = fakeApi({ page: vi.fn().mockRejectedValue(problem(404, 'not_found')) });
    const view = show(createElement(PublicPageScreen, { slug: SLUG, api }));
    await dom.findByTestId('pub-missing');
    view.unmount();
    show(createElement(PublicPageScreen, { slug: 'Not A Slug', api }));
    expect(dom.getByTestId('pub-missing')).toBeTruthy();
    expect(api.page).toHaveBeenCalledTimes(1);
  });

  it('another failure can be tried again', async () => {
    const api = fakeApi({
      page: vi.fn().mockRejectedValueOnce(problem(502, 'upstream')).mockResolvedValue(page()),
    });
    show(createElement(PublicPageScreen, { slug: SLUG, api }));
    await dom.findByTestId('pub-error');
    click('pub-retry');
    expect(await dom.findByTestId('pub-page')).toBeTruthy();
  });
});

describe('the public page', () => {
  it('shows the name as the one h1, the logo, the services with the fee, how it works and the sign-up button', async () => {
    show(createElement(PublicPageScreen, { slug: SLUG, api: fakeApi() }));
    await dom.findByTestId('pub-page');
    expect(dom.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([
      'Test Firm',
    ]);
    expect(dom.getByTestId('pub-intro').textContent).toBe('Здравей');
    expect(dom.getByTestId('pub-service-declaration').textContent).toContain('120,50 €');
    expect(dom.getByTestId('pub-service-declaration').textContent).toContain('всяка година');
    expect(dom.getByTestId('pub-service-declaration').textContent).toContain('с ДДС');
    const trader = dom.getByTestId('pub-trader').textContent;
    for (const part of ['Test Firm Ltd', 'Example City', '1 Example Street', 'BG000000000']) {
      expect(trader).toContain(part);
    }
    expect(dom.getByTestId('pub-privacy-info').textContent).toContain('Test Firm');
    expect(dom.getByTestId('pub-privacy-text').textContent).toBe('Пазим данните ти.');
    expect(dom.getByTestId('pub-privacy-url')).toBeTruthy();
    expect(dom.getByTestId('pub-platform')).toBeTruthy();
    expect(dom.getByTestId('pub-service-advice').textContent).toContain('Цената се уговаря');
    expect(dom.getByTestId('pub-how')).toBeTruthy();
    expect(dom.getByTestId('pub-logo').getAttribute('aria-label') ?? '').toContain('Test Firm');
    click('pub-sign-up');
    expect(router.push).toHaveBeenCalledWith('/firms/test-firm/sign-up');
    expect(dom.queryByTestId('pub-join')).toBeNull();
  });

  it('a page whose sign-up is closed has no buttons and says so', async () => {
    const api = fakeApi({ page: vi.fn().mockResolvedValue(page({ signUpOpen: false })) });
    show(createElement(PublicPageScreen, { slug: SLUG, api }));
    await dom.findByTestId('pub-closed');
    expect(dom.queryByTestId('pub-sign-up')).toBeNull();
  });
});

async function openForm(api = fakeApi()) {
  show(createElement(SignUpScreen, { slug: SLUG, api }));
  await dom.findByTestId('pub-submit');
  return api;
}
const fill = () => {
  type('pub-name-field', 'Test Person');
  type('pub-email', 'person@example.test');
  type('pub-password', 'a long test passphrase');
};

describe('the sign-up form', () => {
  it('starts with both boxes and the news box unticked', async () => {
    await openForm();
    for (const id of ['pub-terms', 'pub-privacy', 'pub-news']) {
      expect(dom.getByTestId(id).getAttribute('aria-checked')).toBe('false');
    }
  });

  it('refuses without a name, a valid e-mail, a long password or the two boxes, and sends nothing', async () => {
    const api = await openForm();
    click('pub-submit');
    expect(dom.getByRole('alert').textContent).toContain('името');
    type('pub-name-field', 'Test Person');
    click('pub-submit');
    expect(dom.getAllByRole('alert').length).toBeGreaterThan(0);
    type('pub-email', 'person@example.test');
    type('pub-password', 'short');
    click('pub-submit');
    expect(dom.getAllByRole('alert').length).toBeGreaterThan(0);
    type('pub-password', 'a long test passphrase');
    click('pub-submit');
    expect((await dom.findByTestId('pub-consent-error')).textContent).toContain('общите условия');
    click('pub-terms');
    click('pub-submit');
    expect((await dom.findByTestId('pub-consent-error')).textContent).toContain('поверителност');
    expect(api.signUp).not.toHaveBeenCalled();
  });

  it('sends what she typed with the ticks she made, then shows the check-your-e-mail answer', async () => {
    const api = await openForm();
    fill();
    click('pub-terms');
    click('pub-privacy');
    click('pub-news');
    click('pub-submit');
    await dom.findByTestId('pub-sent');
    expect(api.signUp).toHaveBeenCalledWith(SLUG, {
      email: 'person@example.test',
      password: 'a long test passphrase',
      displayName: 'Test Person',
      acceptTerms: true,
      newsConsent: true,
    });
    expect(dom.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('a 429 is shown plainly with the wait, as an alert, and the form stays', async () => {
    const api = fakeApi({
      signUp: vi.fn().mockRejectedValue(problem(429, 'rate_limited', 300_000)),
    });
    await openForm(api);
    fill();
    click('pub-terms');
    click('pub-privacy');
    click('pub-submit');
    const alert = await dom.findByTestId('pub-form-error');
    expect(alert.textContent).toContain('5 мин');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(dom.queryByTestId('pub-sent')).toBeNull();
  });

  it('a closed page at the moment of sending (404) says so', async () => {
    const api = fakeApi({ signUp: vi.fn().mockRejectedValue(problem(404, 'not_found')) });
    await openForm(api);
    fill();
    click('pub-terms');
    click('pub-privacy');
    click('pub-submit');
    expect((await dom.findByTestId('pub-form-error')).textContent).toContain('вече не приема');
  });

  it('a page with sign-up closed has no form', async () => {
    const api = fakeApi({ page: vi.fn().mockResolvedValue(page({ signUpOpen: false })) });
    show(createElement(SignUpScreen, { slug: SLUG, api }));
    await dom.findByTestId('pub-closed');
    expect(dom.queryByTestId('pub-submit')).toBeNull();
  });
});

const PERSON = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4e';
const bootstrap = {
  me: {
    status: 'ok',
    value: { id: PERSON, roles: ['TAX_USER'], tier: 'personal', via: 'cookie', csrfToken: 'c' },
  },
  flags: { status: 'ok', value: { flags: {}, revision: 1 } },
  firm: { status: 'none' },
  portal: { status: 'none' },
};

describe('join and the buttons of a signed-in account', () => {
  it('signed out: join asks her to sign in first', async () => {
    show(createElement(JoinScreen, { slug: SLUG, api: fakeApi() }));
    expect(await dom.findByTestId('pub-join-signed-out')).toBeTruthy();
  });

  it('signed in: the page offers Join, and joining sends the news tick and reads as asked', async () => {
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(
        new URL(url).pathname === '/api/v1/bootstrap'
          ? new Response(JSON.stringify(bootstrap), { status: 200 })
          : new Response('{}', { status: 401 }),
      ),
    );
    const api = fakeApi();
    const view = render(
      createElement(Providers, null, createElement(PublicPageScreen, { slug: SLUG, api })),
    );
    await dom.findByTestId('pub-join');
    expect(dom.queryByTestId('pub-sign-up')).toBeNull();
    view.unmount();
    render(createElement(Providers, null, createElement(JoinScreen, { slug: SLUG, api })));
    await dom.findByTestId('pub-join-submit');
    click('pub-news');
    click('pub-join-submit');
    await dom.findByTestId('pub-join-done');
    expect(api.join).toHaveBeenCalledWith(SLUG, true);
  });

  it('already a member and an unverified e-mail have their own words', async () => {
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(
        new URL(url).pathname === '/api/v1/bootstrap'
          ? new Response(JSON.stringify(bootstrap), { status: 200 })
          : new Response('{}', { status: 401 }),
      ),
    );
    const api = fakeApi({
      join: vi
        .fn()
        .mockRejectedValueOnce(problem(409, 'already_member'))
        .mockRejectedValue(problem(403, 'email_not_verified')),
    });
    render(createElement(Providers, null, createElement(JoinScreen, { slug: SLUG, api })));
    await dom.findByTestId('pub-join-submit');
    click('pub-join-submit');
    expect((await dom.findByTestId('pub-join-error')).textContent).toContain('Вече си член');
    click('pub-join-submit');
    await waitFor(() => {
      expect(dom.getByTestId('pub-join-error').textContent).toContain('Потвърди имейла');
    });
  });
});

describe('the model', () => {
  it('writes the fee as a decimal string with its currency, in the language', () => {
    const service = page().services[0];
    if (!service) throw new Error('fixture');
    expect(feeText(service, 'en')).toBe('120.50 €');
    expect(feeText({ ...service, feeFrom: null }, 'en')).toBeUndefined();
  });

  it('takes the firm text in the language, else the other one', () => {
    expect(pageText({ en: 'Hi' }, 'bg')).toBe('Hi');
    expect(pageText({ bg: 'Здрасти', en: 'Hi' }, 'bg')).toBe('Здрасти');
    expect(pageText({}, 'en')).toBe('');
  });

  it('knows an address, the first problem of a form and the wait in minutes', () => {
    expect(isSlug('test-firm')).toBe(true);
    expect(isSlug('-bad-')).toBe(false);
    expect(formProblem(EMPTY_FORM)?.field).toBe('name');
    expect(waitMinutes(61_000)).toBe(2);
    expect(waitMinutes(undefined)).toBe(1);
  });
});

describe('the link of the sign-in-and-join mail (/firms/by-id/{firmId}/join)', () => {
  const FIRM = '00000000-0000-4000-8000-0000000000f1';

  it('asks for the address and replaces the route with /firms/{slug}/join', async () => {
    const api = fakeApi();
    show(createElement(JoinByIdScreen, { firmId: FIRM, api }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/firms/test-firm/join');
    });
    expect(api.slugOf).toHaveBeenCalledWith(FIRM);
  });

  it('flag off or an id that is not one: no such page, nothing asked', () => {
    const api = fakeApi();
    const bad = show(createElement(JoinByIdScreen, { firmId: 'nope', api }));
    expect(dom.getByTestId('pub-missing')).toBeTruthy();
    bad.unmount();
    setFlagOverride('portal.public_page', false);
    show(createElement(JoinByIdScreen, { firmId: FIRM, api }));
    expect(dom.getByTestId('pub-missing')).toBeTruthy();
    expect(api.slugOf).not.toHaveBeenCalled();
  });

  it('404 reads as no such page and does not redirect', async () => {
    const api = fakeApi({ slugOf: vi.fn().mockRejectedValue(problem(404, 'not_found')) });
    show(createElement(JoinByIdScreen, { firmId: FIRM, api }));
    await dom.findByTestId('pub-missing');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('429 and network errors give a plain alert with a retry that asks again', async () => {
    const api = fakeApi({
      slugOf: vi
        .fn()
        .mockRejectedValueOnce(problem(429, 'rate_limited'))
        .mockResolvedValue({ slug: 'test-firm' }),
    });
    show(createElement(JoinByIdScreen, { firmId: FIRM, api }));
    expect((await dom.findByTestId('pub-error')).getAttribute('role')).toBe('alert');
    click('pub-retry');
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/firms/test-firm/join');
    });
  });
});
