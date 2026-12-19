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
