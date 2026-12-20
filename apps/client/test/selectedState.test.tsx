// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { selectedProps } from '../src/components/selectedState';
import { SheetTabBar } from '../src/features/firm/components/SideSheet';
import { fakeApi, renderFirm } from './firmFixtures';

describe('selected state on the web', () => {
  it('sets aria-selected next to accessibilityState', () => {
    expect(selectedProps(true)).toMatchObject({ 'aria-selected': true });
    expect(selectedProps(false, true).accessibilityState).toEqual({
      selected: false,
      disabled: true,
    });
  });

  it('allows aria-selected only where the role does (tab, option, row, gridcell)', () => {
    for (const role of ['tab', 'option', 'row', 'gridcell'] as const) {
      expect(selectedProps(true, false, role)).toMatchObject({ 'aria-selected': true });
    }
    const button = selectedProps(true, false, 'button');
    expect(button).not.toHaveProperty('aria-selected');
    expect(button).toMatchObject({ 'aria-pressed': true });
    const link = selectedProps(true, false, 'link');
    expect(link).not.toHaveProperty('aria-selected');
    expect(link).not.toHaveProperty('aria-pressed');
  });

  it('tabs of a side sheet say which one is selected', () => {
    renderFirm(
      createElement(SheetTabBar, {
        tabs: [
          { key: 'a', label: 'A' },
          { key: 'b', label: 'B' },
        ],
        selected: 'b',
        label: 'Tabs',
        onSelect: () => undefined,
      }),
      fakeApi({}),
    );
    expect(screen.getByTestId('sheet-tab-a').getAttribute('aria-selected')).toBe('false');
    expect(screen.getByTestId('sheet-tab-b').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('sheet-tab-b').getAttribute('role')).toBe('tab');
  });
});
