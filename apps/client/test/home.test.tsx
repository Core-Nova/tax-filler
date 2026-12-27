// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CaseInfo } from '../src/interview/types';
import { HomeBody } from '../src/features/home/components/HomeBody';
import { HomeReturns } from '../src/features/home/components/HomeReturns';
import { HomeStages } from '../src/features/home/components/HomeStages';
import { groupReturns, startChoices } from '../src/features/home/model/returns';
import {
  type HomeData,
  type StageId,
  type StageState,
  hasStarted,
  hrefForNext,
} from '../src/features/home/model/home';
import { renderDom } from './dom';

const CASE: CaseInfo = {
  id: 'c1',
  taxYear: 2026,
  currency: 'EUR',
  status: 'in_progress',
  version: 1,
};
const IDS: StageId[] = ['questions', 'documents', 'details', 'review', 'prepared'];

function homeOf(states: StageState[], next: HomeData['next'], hasCase = true): HomeData {
  return {
    case: hasCase ? CASE : null,
    stages: IDS.map((id, i) => ({ id, state: states[i] ?? 'not_started' })),
    progress: null,
    missingCount: 0,
    next,
  };
}

function renderBody(home: HomeData | null) {
  const onContinue = vi.fn();
  renderDom(
    <HomeBody
      me={{ id: 'u1', roles: ['TAXPAYER'] }}
      home={home}
      onContinue={onContinue}
      onDocuments={vi.fn()}
      onAccount={vi.fn()}
      onSignOut={vi.fn()}
      onToggleLang={vi.fn()}
    />,
  );
  return onContinue;
}

describe('home stages', () => {
  it('lists the five stages with a mark and words for each state', () => {
    const home = homeOf(['done', 'in_progress', 'not_started'], { screen: 'documents' });
    renderDom(<HomeStages stages={home.stages} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByTestId('stage-mark-questions').textContent).toBe('✓');
    expect(screen.getByTestId('stage-state-questions').textContent).toBe('готово');
    expect(screen.getByTestId('stage-state-documents').textContent).toBe('в процес');
    expect(screen.getByTestId('stage-mark-details').textContent).toBe('○');
    expect(screen.getByTestId('stage-state-review').textContent).toBe('не е започнато');
  });
});

describe('Continue target', () => {
  it.each<[HomeData['next'], string]>([
    [{ screen: 'interview' }, '/interview'],
    [{ screen: 'interview', key: 'S2' }, '/interview/S2'],
    [{ screen: 'documents' }, '/documents'],
    [{ screen: 'documents', key: 'd1' }, '/documents?focus=d1'],
    [{ screen: 'details' }, '/details'],
    [{ screen: 'details', key: 'iban' }, '/details?focus=iban'],
    [{ screen: 'review' }, '/review'],
    [{ screen: 'prepared' }, '/prepared'],
  ])('maps %j to %s', (next, href) => {
    expect(hrefForNext(next)).toBe(href);
  });

  it('reads Start before anything is done and Continue after', () => {
    expect(hasStarted(null)).toBe(false);
    expect(hasStarted(homeOf(['done'], { screen: 'interview' }, false))).toBe(false);
    expect(hasStarted(homeOf([], { screen: 'interview' }))).toBe(false);
    expect(hasStarted(homeOf(['in_progress'], { screen: 'interview' }))).toBe(true);
  });

  it('shows Start with no stages yet and calls onContinue', () => {
    const onContinue = renderBody(null);
    expect(screen.getByTestId('start-interview').textContent).toBe('Започни');
    expect(screen.queryByTestId('stage-questions')).toBeNull();
    fireEvent.click(screen.getByTestId('start-interview'));
    expect(onContinue).toHaveBeenCalledOnce();
    expect(screen.getByTestId('start-return').contains(screen.getByTestId('start-interview'))).toBe(
      true,
    );
    expect(screen.queryByTestId('continue-return')).toBeNull();
  });

  it.each<[StageState[]]>([
    [['in_progress']],
    [['done', 'in_progress']],
    [['done', 'done', 'done', 'in_progress']],
    [['done', 'done', 'done', 'done', 'done']],
  ])('shows Continue and every stage for %j', (states) => {
    renderBody(homeOf(states, { screen: 'review' }));
    // the main button names the year of the return it continues (DM08)
    expect(screen.getByTestId('start-interview').textContent).toBe(
      'Продължи декларацията за 2026\u00a0г.',
    );
    expect(
      screen.getByTestId('continue-return').contains(screen.getByTestId('start-interview')),
    ).toBe(true);
    expect(screen.queryByTestId('start-return')).toBeNull();
    for (const id of IDS) expect(screen.getByTestId(`stage-${id}`)).toBeTruthy();
  });
});

const caseOf = (id: string, taxYear: number, country = 'BG', over: Partial<CaseInfo> = {}) =>
  ({
    id,
    taxYear,
    currency: 'EUR',
    status: 'in_progress',
    version: 1,
    jurisdiction: { country, taxYear, currency: 'EUR' },
    ...over,
  }) as CaseInfo;
const pack = (country: string, taxYear: number, status: 'open' | 'closed' = 'open') =>
  ({ country, taxYear, packVersion: '1', status, currency: 'EUR', languages: ['en'] }) as never;

function htmlOf(returns?: Parameters<typeof HomeBody>[0]['returns']) {
  const { container, unmount } = renderDom(
    <HomeBody
      me={{ id: 'u1', roles: ['TAXPAYER'] }}
      home={homeOf(['in_progress'], { screen: 'review' })}
      onContinue={vi.fn()}
      onDocuments={vi.fn()}
      onAccount={vi.fn()}
      onSignOut={vi.fn()}
      onToggleLang={vi.fn()}
      {...(returns ? { returns } : {})}
    />,
  );
  const html = container.innerHTML;
  unmount();
  return html;
}

describe('returns by country and year (CY17)', () => {
  it('looks exactly as before for one Bulgarian return and one open year', () => {
    const plain = htmlOf();
    const single = htmlOf({
      cases: [caseOf('c1', 2026)],
      choices: startChoices({ jurisdictions: [pack('BG', 2026)], default: null } as never, [
        caseOf('c1', 2026),
      ]),
      onStart: vi.fn(),
    });
    expect(single).toBe(plain);
    expect(plain).toMatchSnapshot();
  });

  it('groups by country and year, newest first, and names no country while there is one', () => {
    const groups = groupReturns([
      caseOf('a', 2025),
      caseOf('b', 2026),
      caseOf('c', 2026, 'BG', { kind: 'corrective' }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.cases.map((c) => c.taxYear)).toEqual([2026, 2025]);
    renderDom(
      <HomeReturns cases={[caseOf('a', 2025), caseOf('b', 2026)]} choices={[]} onStart={vi.fn()} />,
    );
    expect(screen.getByTestId('return-BG-2026')).toBeTruthy();
    expect(screen.getByTestId('return-BG-2025')).toBeTruthy();
    expect(screen.queryByTestId('returns-country-BG')).toBeNull();
  });

  it('names the country once more than one country is in play', () => {
    renderDom(
      <HomeReturns
        cases={[caseOf('a', 2026), caseOf('d', 2026, 'DE')]}
        choices={[]}
        onStart={vi.fn()}
      />,
    );
    expect(screen.getByTestId('returns-country-BG').textContent).toBe('България');
    expect(screen.getByTestId('returns-country-DE').textContent).toBe('DE');
  });

  it('offers the open packs without a return, only while more than one is open', () => {
    const listing = {
      jurisdictions: [pack('BG', 2026), pack('BG', 2025), pack('BG', 2024, 'closed')],
      default: null,
    } as never;
    const cases = [caseOf('b', 2026)];
    const choices = startChoices(listing, cases);
    expect(choices.map((c) => `${c.country}/${c.taxYear}`)).toEqual(['BG/2025']);
    const onStart = vi.fn();
    renderDom(<HomeReturns cases={cases} choices={choices} onStart={onStart} />);
    fireEvent.click(screen.getByTestId('start-BG-2025'));
    expect(onStart).toHaveBeenCalledWith(choices[0]);
    expect(startChoices({ jurisdictions: [pack('BG', 2026)], default: null } as never, [])).toEqual(
      [],
    );
  });
});
