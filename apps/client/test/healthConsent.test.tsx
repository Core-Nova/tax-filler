// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import { HealthConsentGate } from '../src/features/account/components/HealthConsentGate';
import type { ConsentPurpose } from '../src/features/account/model/consents';
import {
  healthConsentStatus,
  isHealthQuestion,
  noneValueFor,
  stepNeeded,
} from '../src/features/account/model/healthConsent';
import { DetailsScreen } from '../src/features/finish/components/Screens';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { messages } from '../src/i18n/messages';
import type { Question } from '../src/interview/types';
import { CASE } from './finishFixtures';
import { renderDom } from './dom';

/** V13: the separate health-data consent before a disability question or a disabled child. */

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));

const CONSENTS = '/api/v1/account/consents';
type Reply = { status: number; body?: unknown };
interface Call {
  method: string;
  path: string;
  body: unknown;
}

const health = (over: Partial<ConsentPurpose> = {}): ConsentPurpose => ({
  purpose: 'health_data',
  currentVersion: '1',
  required: false,
  withdrawable: true,
  status: 'none',
  version: null,
  decidedAt: null,
  channel: null,
  requiresAcceptance: false,
  document: null,
  effectiveDate: null,
  material: false,
  changes: {},
  ...over,
});
const overview = (...purposes: ConsentPurpose[]) => ({
  requiresAcceptance: false,
  purposes,
  history: [],
});
const GIVEN = overview(
  health({ status: 'given', version: '1', decidedAt: '2026-12-01T09:00:00Z' }),
);
const NONE = overview(health());

/** The mark a pack puts on a disability question (V35), as BG's L2 and L3 carry it. */
const HEALTH: Partial<Question> = { dataCategory: 'health', noneValues: ['no'] };

const question = (key: string, over: Partial<Question> = {}): Question => ({
  key,
  block: 'L',
  type: 'SINGLE',
  text: { bg: `Въпрос ${key}`, en: `Question ${key}` },
  options: [
    { value: 'yes', label: { bg: 'Да', en: 'Yes' } },
    { value: 'no', label: { bg: 'Не', en: 'No' } },
  ],
  ...over,
});

let calls: Call[];
/** What the answers about the consents wait for. */
let held: Promise<void>;

/** Holds the answers about the consents back until `release`. */
function holdConsents() {
  const gate = new EventTarget();
  held = new Promise((resolve) => {
    gate.addEventListener('open', () => {
      resolve();
    });
  });
  return { release: () => gate.dispatchEvent(new Event('open')) };
}
let replies: Record<string, Reply | Reply[]>;
let answers: Record<string, string>;
let stored: { children: unknown[] };

const pick = (key: string): Reply => {
  const r = replies[key];
  const missing = { status: 404, body: { code: 'not_found' } };
  if (Array.isArray(r)) return (r.length > 1 ? r.shift() : r[0]) ?? missing;
  return r ?? missing;
};

beforeEach(() => {
  calls = [];
  held = Promise.resolve();
  answers = { S3: 'yes', L2: 'no' };
  stored = { children: [] };
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/account/sessions': { status: 200, body: { sessions: [] } },
    [`GET ${CONSENTS}`]: { status: 200, body: NONE },
    'POST /api/v1/cases': { status: 200, body: CASE },
    'GET /api/v1/cases/c1/missing': { status: 200, body: { case: CASE, missing: [] } },
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const u = new URL(url);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path: u.pathname, body });
    if (method === 'GET' && u.pathname === '/api/v1/cases/c1/details') {
      return json({
        status: 200,
        body: { case: CASE, stored: { details: {}, taxResidence: null, ...stored } },
      });
    }
    if (method === 'GET' && u.pathname === '/api/v1/cases/c1/interview') {
      return json({ status: 200, body: { case: CASE, step: {}, currentValue: null, answers } });
    }
    const reply = pick(`${method} ${u.pathname}`);
    return u.pathname === CONSENTS ? held.then(() => json(reply)) : json(reply);
  });
  setFlagOverride('consent.health_data', true);
});

afterEach(() => {
  setFlagOverride('consent.health_data', undefined);
  vi.unstubAllGlobals();
});

function json(r: Reply): Promise<Response> {
  const body = r.body === undefined ? null : JSON.stringify(r.body);
  const headers = { 'content-type': 'application/json' };
  return Promise.resolve(new Response(body, { status: r.status, headers }));
}

const posts = () => calls.filter((c) => c.method === 'POST' && c.path === CONSENTS);
const bg = messages.bg;

describe('health consent model', () => {
  it('takes the health mark and the answer that means none from the question the pack serves', () => {
    expect(isHealthQuestion(question('L2', HEALTH))).toBe(true);
    expect(isHealthQuestion(question('L2'))).toBe(false);
    expect(isHealthQuestion(question('X1', { dataCategory: 'genetic' }))).toBe(false);
    expect(noneValueFor(question('L2', HEALTH))).toBe('no');
    expect(noneValueFor(question('L2', { dataCategory: 'health' }))).toBeNull();
    expect(noneValueFor(question('N1', { type: 'NUMBER', ...HEALTH, noneValues: ['0'] }))).toBe(0);
    expect(noneValueFor(question('P1', { type: 'PERCENT', ...HEALTH, noneValues: ['0'] }))).toBe(0);
    expect(noneValueFor(question('M1', { type: 'MONEY', ...HEALTH, noneValues: ['0'] }))).toBe('0');
    expect(
      noneValueFor(question('C1', { type: 'MULTI', ...HEALTH, noneValues: ['none'] })),
    ).toEqual(['none']);
    expect(noneValueFor(question('T1', { type: 'TEXT', dataCategory: 'health' }))).toBeNull();
  });

  it('reads the purpose status and decides when the step stands', () => {
    expect(healthConsentStatus(undefined, 'none')).toBe('loading');
    expect(healthConsentStatus(undefined, 'unavailable')).toBe('unavailable');
    expect(healthConsentStatus(undefined, 'error')).toBe('error');
    expect(healthConsentStatus(GIVEN, 'none')).toBe('given');
    expect(healthConsentStatus(NONE, 'none')).toBe('needed');
    expect(healthConsentStatus(overview(), 'none')).toBe('unavailable');
    expect(stepNeeded('needed', false)).toBe(true);
    expect(stepNeeded('given', true)).toBe(false);
    // an accountant's own cases need no consent; a refusal from filing opens the owner-only explanation
    expect(stepNeeded('unavailable', false)).toBe(false);
    expect(stepNeeded('unavailable', true)).toBe(true);
  });
});

function Gate({
  q = question('L2', HEALTH),
  error,
  onDecline = () => undefined,
}: Readonly<{
  q?: Question;
  error?: string;
  onDecline?: (none: unknown) => void;
}>) {
  return (
    <HealthConsentGate question={q} serverError={error} layout="screen" onDecline={onDecline}>
      {(shown) => <Text testID="the-question">{`question ${shown ?? 'no error'}`}</Text>}
    </HealthConsentGate>
  );
}

function Refusable() {
  const [error, setError] = useState<string>();
  return (
    <>
      <Gate error={error} />
      <Pressable
        testID="refuse"
        onPress={() => {
          setError('health_consent_required');
        }}
      >
        <Text>refuse</Text>
      </Pressable>
    </>
  );
}

describe('the consent step before a disability question', () => {
  it('flag off: the question shows and nothing is asked of identity', async () => {
    setFlagOverride('consent.health_data', false);
    renderDom(<Gate />);
    await screen.findByTestId('the-question');
    expect(calls.some((c) => c.path === CONSENTS)).toBe(false);
  });

  it('another question needs no consent', async () => {
    renderDom(<Gate q={question('S3')} />);
    await screen.findByTestId('the-question');
    expect(screen.queryByTestId('health-consent')).toBeNull();
  });

  it('without the consent it shows its own step with two equal actions and nothing ticked', async () => {
    renderDom(<Gate />);
    await screen.findByTestId('health-consent');
    expect(screen.queryByTestId('the-question')).toBeNull();
    expect(screen.getByTestId('health-title').textContent).toBe(bg['healthConsent.title']);
    expect(screen.getByTestId('health-what').textContent).toContain('здравето');
    expect(screen.getByTestId('health-withdraw').textContent).toContain('оттеглиш');
    const agree = screen.getByTestId('health-agree');
    const decline = screen.getByTestId('health-decline');
    expect(agree.textContent).toBe(bg['healthConsent.agree']);
    expect(decline.textContent).toBe(bg['healthConsent.decline']);
    expect(screen.getByTestId('health-decline-note').textContent).toContain(
      'няма да бъде приложено',
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(agree.className).toBe(decline.className);
    expect(posts()).toEqual([]);
  });

  it('"I agree" records the consent with the version in force, then shows the question', async () => {
    replies[`POST ${CONSENTS}`] = { status: 200, body: GIVEN };
    renderDom(<Gate />);
    fireEvent.click(await screen.findByTestId('health-agree'));
    await screen.findByTestId('the-question');
    expect(posts().map((c) => c.body)).toEqual([
      { purpose: 'health_data', version: '1', decision: 'given' },
    ]);
  });

  it('a failed decision shows its message and keeps the step', async () => {
    replies[`POST ${CONSENTS}`] = { status: 409, body: { code: 'outdated_version' } };
    renderDom(<Gate />);
    fireEvent.click(await screen.findByTestId('health-agree'));
    await screen.findByTestId('health-error');
    expect(screen.getByTestId('health-consent')).toBeTruthy();
  });

  it('"No, continue without" records nothing and answers with the none value', async () => {
    const onDecline = vi.fn();
    renderDom(<Gate onDecline={onDecline} />);
    fireEvent.click(await screen.findByTestId('health-decline'));
    expect(onDecline).toHaveBeenCalledWith('no');
    expect(posts()).toEqual([]);
  });

  it('a given consent shows the question', async () => {
    replies[`GET ${CONSENTS}`] = { status: 200, body: GIVEN };
    renderDom(<Gate />);
    await screen.findByTestId('the-question');
    expect(screen.queryByTestId('health-consent')).toBeNull();
  });

  it('a save refused for a missing consent opens the step again, without the error text', async () => {
    // the consent was given when the question opened and withdrawn in another tab since
    replies[`GET ${CONSENTS}`] = [
      { status: 200, body: GIVEN },
      { status: 200, body: NONE },
    ];
    renderDom(<Refusable />);
    await screen.findByTestId('the-question');
    fireEvent.click(screen.getByTestId('refuse'));
    await screen.findByTestId('health-consent');
    expect(screen.queryByText(bg['error.health_consent_required'])).toBeNull();
  });

  it('after agreeing again the refusal is not shown under the question', async () => {
    replies[`POST ${CONSENTS}`] = { status: 200, body: GIVEN };
    renderDom(<Gate error="health_consent_required" />);
    fireEvent.click(await screen.findByTestId('health-agree'));
    await waitFor(() => {
      expect(screen.getByTestId('the-question').textContent).toBe('question no error');
    });
  });

  it('someone acting for the owner cannot agree: an explanation after the refusal, none before', async () => {
    replies[`GET ${CONSENTS}`] = { status: 403, body: { code: 'owner_in_person_required' } };
    const view = renderDom(<Gate />);
    await screen.findByTestId('the-question');
    view.unmount();
    renderDom(<Gate error="health_consent_required" />);
    await screen.findByTestId('health-owner-only');
    expect(screen.queryByTestId('health-agree')).toBeNull();
    expect(screen.getByTestId('health-decline')).toBeTruthy();
  });

  it('a failed check can be retried', async () => {
    const failed = { status: 500, body: { code: 'upstream_error' } };
    replies[`GET ${CONSENTS}`] = [failed, failed, failed, { status: 200, body: GIVEN }];
    renderDom(<Gate />);
    await screen.findByTestId('health-load-failed');
    fireEvent.click(screen.getByTestId('health-retry'));
    await screen.findByTestId('the-question');
    expect(screen.getByTestId('the-question')).toBeTruthy();
  });
});

async function open() {
  renderDom(<DetailsScreen />);
  await screen.findByTestId('details-title');
}

function addChild() {
  fireEvent.click(screen.getByTestId('children-add'));
}

describe('a disabled child on Your details', () => {
  it('ticking "disabled" without the consent opens the step; agreeing ticks it', async () => {
    replies[`POST ${CONSENTS}`] = { status: 200, body: GIVEN };
    await open();
    addChild();
    await waitFor(() => {
      expect(screen.getByTestId('child-0-disabled')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('child-0-disabled'));
    fireEvent.click(await screen.findByTestId('health-agree'));
    await waitFor(() => {
      expect(screen.getByTestId('child-0-disabled')).toBeTruthy();
    });
    expect(screen.getByTestId('child-0-disabled').getAttribute('aria-checked')).toBe('true');
    expect(posts()).toHaveLength(1);
  });

  it('a tick made before the consents are read waits for them, then asks', async () => {
    const consents = holdConsents();
    await open();
    addChild();
    fireEvent.click(await screen.findByTestId('child-0-disabled'));
    expect(screen.queryByTestId('health-agree')).toBeNull();
    expect(screen.getByTestId('child-0-disabled').getAttribute('aria-checked')).toBe('false');
    consents.release();
    fireEvent.click(await screen.findByTestId('health-decline'));
    const box = await screen.findByTestId('child-0-disabled');
    expect(box.getAttribute('aria-checked')).toBe('false');
  });

  it('declining leaves the child unmarked and records nothing', async () => {
    await open();
    addChild();
    await waitFor(() => {
      expect(screen.getByTestId('child-0-disabled')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('child-0-disabled'));
    fireEvent.click(await screen.findByTestId('health-decline'));
    await waitFor(() => {
      expect(screen.getByTestId('child-0-disabled')).toBeTruthy();
    });
    expect(screen.getByTestId('child-0-disabled').getAttribute('aria-checked')).toBe('false');
    expect(posts()).toEqual([]);
  });

  it('with the consent given the tick works at once', async () => {
    replies[`GET ${CONSENTS}`] = { status: 200, body: GIVEN };
    await open();
    addChild();
    await waitFor(() => {
      expect(screen.getByTestId('child-0-disabled')).toBeTruthy();
    });
    await waitFor(() => {
      fireEvent.click(screen.getByTestId('child-0-disabled'));
      expect(screen.queryByTestId('health-consent')).toBeNull();
      expect(screen.getByTestId('child-0-disabled').getAttribute('aria-checked')).toBe('true');
    });
  });

  it('a save refused for a missing consent opens the step; agreeing asks to save again', async () => {
    answers = { S3: 'no' };
    replies[`PUT /api/v1/cases/c1/details`] = {
      status: 403,
      body: { code: 'health_consent_required' },
    };
    replies[`POST ${CONSENTS}`] = { status: 200, body: GIVEN };
    await open();
    fireEvent.click(screen.getByTestId('details-save'));
    fireEvent.click(await screen.findByTestId('health-agree'));
    await screen.findByTestId('details-title');
    expect(screen.getByText(bg['details.healthConsentSaved'])).toBeTruthy();
  });

  it('flag off: the tick works and the consent is never read', async () => {
    setFlagOverride('consent.health_data', false);
    await open();
    addChild();
    await waitFor(() => {
      expect(screen.getByTestId('child-0-disabled')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('child-0-disabled'));
    expect(screen.getByTestId('child-0-disabled').getAttribute('aria-checked')).toBe('true');
    expect(calls.some((c) => c.path === CONSENTS)).toBe(false);
  });
});

function rows() {
  return screen.findByTestId('consent-health_data');
}

describe('consents section of the account page', () => {
  it('flag off: the health_data purpose is not listed', async () => {
    setFlagOverride('consent.health_data', false);
    replies[`GET ${CONSENTS}`] = {
      status: 200,
      body: overview(health(), { ...health(), purpose: 'terms' }),
    };
    renderDom(<AccountScreen />);
    await screen.findByTestId('consent-terms');
    expect(screen.queryByTestId('consent-health_data')).toBeNull();
  });

  it('lists the consent with its status and "Give consent" when it was not given', async () => {
    replies[`POST ${CONSENTS}`] = { status: 200, body: GIVEN };
    renderDom(<AccountScreen />);
    await rows();
    expect(screen.getByTestId('consent-health_data-status').textContent).toContain('Не е прието');
    expect(screen.getByTestId('consent-health_data-description')).toBeTruthy();
    fireEvent.click(screen.getByTestId('consent-health_data-give'));
    await screen.findByTestId('consent-health_data-withdraw');
    expect(posts().map((c) => c.body)).toEqual([
      { purpose: 'health_data', version: '1', decision: 'given' },
    ]);
  });

  it('withdrawing asks first, says what is deleted, and only then withdraws', async () => {
    replies[`GET ${CONSENTS}`] = { status: 200, body: GIVEN };
    replies[`POST ${CONSENTS}`] = {
      status: 200,
      body: overview(health({ status: 'withdrawn', version: '1' })),
    };
    renderDom(<AccountScreen />);
    fireEvent.click(await screen.findByTestId('consent-health_data-withdraw'));
    const dialog = await screen.findByTestId('confirm-consent-health_data-withdraw');
    expect(dialog.textContent).toContain('изтрива отговорите за увреждане');
    expect(dialog.textContent).toContain('в процес');
    expect(posts()).toEqual([]);
    fireEvent.click(screen.getByTestId('confirm-consent-health_data-withdraw-yes'));
    await screen.findByTestId('consent-health_data-give');
    expect(posts().map((c) => c.body)).toEqual([
      { purpose: 'health_data', version: '1', decision: 'withdrawn' },
    ]);
  });

  it("someone acting for the owner sees no give or withdraw (the whole section is the owner's)", async () => {
    replies[`GET ${CONSENTS}`] = { status: 403, body: { code: 'owner_in_person_required' } };
    renderDom(<AccountScreen />);
    await waitFor(() => {
      expect(calls.some((c) => c.path === CONSENTS)).toBe(true);
    });
    expect(screen.queryByTestId('consent-health_data-give')).toBeNull();
    expect(screen.queryByTestId('consent-health_data-withdraw')).toBeNull();
  });
});
