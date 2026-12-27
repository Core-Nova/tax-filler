// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameInset } from '../src/components/contentWidth';
import { HomeBody } from '../src/features/home/components/HomeBody';
import { HomeProgress } from '../src/features/home/components/HomeStages';
import { SignedInHome } from '../src/features/home/components/SignedInHome';
import {
  type HomeData,
  focusCase,
  homeLayoutFor,
  mainAction,
  signedInLabel,
} from '../src/features/home/model/home';
import { chosenCase, unchooseCase } from '../src/features/questionnaire';
import type { CaseInfo } from '../src/interview/types';
import { size } from '../src/theme/tokens';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useFocusEffect: (callback: () => void) => {
      useEffect(callback, [callback]);
    },
  };
});

const ACCOUNT_ID = '0b7f6c1e-3a52-4c1d-9a7e-2f4b8d9c1e05';

const caseOf = (id: string, taxYear: number): CaseInfo => ({
  id,
  taxYear,
  currency: 'EUR',
  status: 'in_progress',
  version: 1,
  jurisdiction: { country: 'BG', taxYear, currency: 'EUR' },
});

const C26 = caseOf('c26', 2026);
const C25 = caseOf('c25', 2025);

function homeOf(own: CaseInfo | null, answered = false): HomeData {
  return {
    case: own,
    stages: (['questions', 'documents', 'details', 'review', 'prepared'] as const).map((id) => ({
      id,
      state: answered && id === 'questions' ? 'in_progress' : 'not_started',
    })),
    progress: null,
    missingCount: 0,
    next: { screen: 'interview' },
    returns: [
      { caseId: 'c26', status: 'in_progress', reason: { code: 'questions_open' } },
      { caseId: 'c25', status: 'in_progress', reason: { code: 'in_progress' } },
    ],
  };
}

const handlers = {
  onContinue: vi.fn(),
  onDocuments: vi.fn(),
  onAccount: vi.fn(),
  onSignOut: vi.fn(),
  onToggleLang: vi.fn(),
};

describe('the signed-in account line (bug a)', () => {
  it('shows an e-mail, never an account id', () => {
    expect(signedInLabel({ email: 'person@example.test' })).toBe('person@example.test');
    expect(signedInLabel({})).toBeNull();
    expect(signedInLabel({ email: ACCOUNT_ID })).toBeNull();
    expect(signedInLabel({ email: '   ' })).toBeNull();
  });

  it('leaves out the line when the session carries no e-mail', () => {
    const { container } = renderDom(
      <HomeBody me={{ id: ACCOUNT_ID, roles: ['TAXPAYER'] }} home={homeOf(C26)} {...handlers} />,
    );
    expect(container.textContent).not.toContain(ACCOUNT_ID);
    expect(container.textContent).not.toContain('Влязъл си с профил');
    expect(screen.queryByTestId('signed-in-as')).toBeNull();
  });

  it('shows the e-mail when there is one', () => {
    renderDom(
      <HomeBody
        me={{ id: ACCOUNT_ID, roles: ['TAXPAYER'], email: 'person@example.test' }}
        home={homeOf(C26)}
        {...handlers}
      />,
    );
    expect(screen.getByTestId('signed-in-as').textContent).toBe('person@example.test');
  });
});

describe('the main button continues the return in focus (bug b)', () => {
  it('focuses the picked return, else the server one', () => {
    expect(focusCase('c25', [C26, C25], homeOf(C26))?.id).toBe('c25');
    expect(focusCase(undefined, [C26, C25], homeOf(C26))?.id).toBe('c26');
    expect(focusCase('gone', [C26], homeOf(C26))?.id).toBe('c26');
    expect(focusCase(undefined, [], null)).toBeNull();
  });

  it('opens the interview of a return other than the server one, for that return', () => {
    expect(mainAction(C25, homeOf(C26))).toEqual({
      href: '/interview',
      caseId: 'c25',
      year: 2025,
      started: true,
    });
    expect(mainAction(C26, homeOf(C26))).toMatchObject({
      caseId: 'c26',
      year: 2026,
      started: false,
    });
    expect(mainAction(null, null)).toEqual({
      href: '/interview',
      caseId: null,
      year: null,
      started: false,
    });
  });

  it('names the year it continues', () => {
    renderDom(
      <HomeBody me={{ id: 'u1', roles: [] }} home={homeOf(C26)} focus={C25} {...handlers} />,
    );
    expect(screen.getByTestId('start-interview').textContent).toBe(
      'Продължи декларацията за 2025\u00a0г.',
    );
  });
});

describe('the progress card is about the return it names (bug c)', () => {
  it('for the server return: its year, the reason and the five stages', () => {
    renderDom(<HomeProgress home={homeOf(C26)} focus={C26} />);
    expect(screen.getByTestId('home-progress-title').textContent).toBe(
      'Твоята декларация за 2026\u00a0г.',
    );
    expect(screen.getByTestId('home-progress-reason').textContent).toBe(
      'Още има въпроси без отговор.',
    );
    expect(screen.getByTestId('stage-questions')).toBeTruthy();
  });

  it("for another return: that year's status, never the other year's stages", () => {
    renderDom(<HomeProgress home={homeOf(C26)} focus={C25} />);
    expect(screen.getByTestId('home-progress-title').textContent).toBe(
      'Твоята декларация за 2025\u00a0г.',
    );
    expect(screen.getByTestId('home-progress-status').textContent).toBe('Състояние: в процес');
    expect(screen.queryByTestId('stage-questions')).toBeNull();
  });
});

describe('home layout (DM08)', () => {
  it('is one column on a phone and side by side from the tablet column', () => {
    expect(homeLayoutFor(390)).toBe('phone');
    expect(homeLayoutFor(size.tabletColumn - 1)).toBe('phone');
    expect(homeLayoutFor(size.tabletColumn)).toBe('wide');
  });

  it('on a wide page puts the actions by the heading, the cards in columns, no pinned footer', () => {
    renderDom(
      <HomeBody
        me={{ id: 'u1', roles: ['TAXPAYER'] }}
        home={homeOf(C26)}
        width={1280}
        {...handlers}
      />,
    );
    expect(screen.getByTestId('home-actions').contains(screen.getByTestId('start-interview'))).toBe(
      true,
    );
    expect(screen.getByTestId('home-columns')).toBeTruthy();
    expect(screen.queryByTestId('screen-scroll')).toBeNull();
    expect(screen.getByTestId('sign-out')).toBeTruthy();
  });

  it('inside the frame leaves sign-out and the language to the sidebar and top bar', () => {
    renderDom(
      <FrameInset inset={size.sidebar}>
        <HomeBody
          me={{ id: 'u1', roles: ['TAXPAYER'] }}
          home={homeOf(C26)}
          width={1280 - size.sidebar}
          {...handlers}
        />
      </FrameInset>,
    );
    expect(screen.queryByTestId('sign-out')).toBeNull();
    expect(screen.queryByTestId('lang-switch')).toBeNull();
    expect(screen.getByTestId('open-account')).toBeTruthy();
  });
});

describe('starting a year on Home, then the main button (bug b, end to end)', () => {
  let created = false;
  beforeEach(() => {
    created = false;
    unchooseCase();
    router.push.mockReset();
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
      if (key === 'POST /api/v1/cases') created = true;
      const body = replyFor(key, created);
      const response = new Response(JSON.stringify(body ?? { code: 'not_found' }), {
        status: body ? 200 : 404,
        headers: { 'content-type': 'application/json' },
      });
      return Promise.resolve(response);
    });
  });

  it('continues the 2025 return just started, not the 2026 one', async () => {
    renderDom(<SignedInHome me={{ id: 'u1', roles: ['TAXPAYER'] }} />);
    await waitFor(() => {
      expect(screen.getByTestId('start-BG-2025')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('start-BG-2025'));
    await waitFor(() => {
      expect(screen.getByTestId('start-interview').textContent).toBe(
        'Продължи декларацията за 2025\u00a0г.',
      );
    });
    expect(screen.getByTestId('home-progress-title').textContent).toBe(
      'Твоята декларация за 2025\u00a0г.',
    );
    fireEvent.click(screen.getByTestId('start-interview'));
    expect(router.push).toHaveBeenCalledWith('/interview');
    expect(chosenCase('u1')).toBe('c25');
  });
});

function replyFor(key: string, created: boolean): unknown {
  const cases = created ? [C26, C25] : [C26];
  const replies: Record<string, unknown> = {
    'GET /api/v1/me': { id: 'u1', roles: ['TAXPAYER'], via: 'cookie', csrfToken: 'csrf-1' },
    'GET /api/v1/home': homeOf(C26),
    'GET /api/v1/cases': cases,
    'POST /api/v1/cases': C25,
    'GET /api/v1/jurisdictions': {
      default: null,
      jurisdictions: [2026, 2025].map((taxYear) => ({
        country: 'BG',
        taxYear,
        packVersion: '1',
        status: 'open',
        currency: 'EUR',
        languages: ['bg'],
      })),
    },
  };
  return replies[key];
}
