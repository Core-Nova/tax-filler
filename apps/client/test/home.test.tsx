// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CaseInfo } from '../src/interview/types';
import { HomeBody } from '../src/features/home/components/HomeBody';
import { HomeStages } from '../src/features/home/components/HomeStages';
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
  });

  it.each<[StageState[]]>([
    [['in_progress']],
    [['done', 'in_progress']],
    [['done', 'done', 'done', 'in_progress']],
    [['done', 'done', 'done', 'done', 'done']],
  ])('shows Continue and every stage for %j', (states) => {
    renderBody(homeOf(states, { screen: 'review' }));
    expect(screen.getByTestId('start-interview').textContent).toBe('Продължи');
    for (const id of IDS) expect(screen.getByTestId(`stage-${id}`)).toBeTruthy();
  });
});
