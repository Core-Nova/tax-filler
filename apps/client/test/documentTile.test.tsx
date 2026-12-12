// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DocumentTile } from '../src/components/DocumentTile';
import { renderDom } from './dom';

describe('DocumentTile', () => {
  it('keeps a space between the title, the subtitle and the state, so the visible text reads like the name', () => {
    renderDom(
      <DocumentTile
        testID="tile"
        title="Справка от НАП"
        subtitle="за 2025"
        state="optional"
        stateLabel="по желание"
        actionable
        onPress={() => undefined}
      />,
    );
    const tile = screen.getByTestId('tile');
    // axe (label in name, WCAG 2.5.3) compares the visible text with the accessible name; text
    // blocks that touch each other read as one glued word ("НАПза 2025по желание")
    expect(tile.textContent).toMatch(/Справка от НАП\s+за 2025\s+по желание/);
    expect(tile.getAttribute('aria-label')).toBe('Справка от НАП, по желание');
  });
});
