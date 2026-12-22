// @vitest-environment jsdom
import { fireEvent, screen as dom } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AckCheckbox } from '../src/features/finish/components/AckCheckbox';
import { JourneyView } from '../src/features/journey/components/JourneyHome';
import { SectionProgress } from '../src/features/clientQuestionnaire/components/QuestionnaireParts';
import type { PortalJourney } from '../src/features/journey/api/journeyApi';
import { renderDom } from './dom';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

/** AF63: findings of the first live run of the individual journey (axe aria-required-children, the ARIA check box pattern). */

const journey = {
  clientId: 'c1',
  taxYear: 2026,
  steps: [
    { key: 'questionnaire', state: 'current' },
    { key: 'documents', state: 'unavailable' },
    { key: 'signatures', state: 'waiting' },
    { key: 'filing', state: 'unavailable' },
    { key: 'payment', state: 'unavailable' },
  ],
  first: null,
  waiting: [],
  partial: [],
} as unknown as PortalJourney;

const blocks = [
  { key: 'situation', title: { bg: 'Ситуация', en: 'Situation' }, state: 'done' as const },
  { key: 'rent', title: { bg: 'Наем', en: 'Rent' }, state: 'current' as const },
  { key: 'abroad', title: { bg: 'Чужбина', en: 'Abroad' }, state: 'todo' as const },
];

describe('lists own only list items (axe aria-required-children)', () => {
  it('the journey stepper: every row of the list is a list item', () => {
    renderDom(<JourneyView journey={journey} onRetry={() => undefined} />);
    const list = dom.getByTestId('journey-steps');
    expect(list.getAttribute('role')).toBe('list');
    const rows = Array.from(list.children);
    expect(rows).toHaveLength(5);
    for (const row of rows) expect(row.getAttribute('role')).toBe('listitem');
  });

  it('the questionnaire sections: every row of the list is a list item', () => {
    renderDom(<SectionProgress blocks={blocks} />);
    const list = dom.getByTestId('q-sections');
    expect(list.getAttribute('role')).toBe('list');
    const rows = Array.from(list.children);
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.getAttribute('role')).toBe('listitem');
  });
});

const setup = () => {
  const onToggle = vi.fn();
  renderDom(<AckCheckbox testID="ack" label="Съгласен съм" checked={false} onToggle={onToggle} />);
  return { onToggle, box: dom.getByTestId('ack') };
};

describe('AckCheckbox follows the ARIA check box pattern', () => {
  it('Space ticks it once and keeps the page from scrolling', () => {
    const { onToggle, box } = setup();
    const allowed = fireEvent.keyDown(box, { key: ' ' });
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(allowed).toBe(false); // default prevented
  });

  it('a held Space does not toggle again', () => {
    const { onToggle, box } = setup();
    fireEvent.keyDown(box, { key: ' ' });
    fireEvent.keyDown(box, { key: ' ', repeat: true });
    fireEvent.keyDown(box, { key: ' ', repeat: true });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('Space with a modifier and other keys do nothing', () => {
    const { onToggle, box } = setup();
    fireEvent.keyDown(box, { key: ' ', ctrlKey: true });
    fireEvent.keyDown(box, { key: 'a' });
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('a click still ticks it once, and Enter (key down then up) once', () => {
    const { onToggle, box } = setup();
    fireEvent.click(box);
    expect(onToggle).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.keyUp(box, { key: 'Enter' });
    expect(onToggle).toHaveBeenCalledTimes(2);
  });

  it('one Space press (key down then key up) toggles once', () => {
    const { onToggle, box } = setup();
    fireEvent.keyDown(box, { key: ' ' });
    fireEvent.keyUp(box, { key: ' ' });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
