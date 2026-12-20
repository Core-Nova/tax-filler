// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HelpSheet } from '../src/features/questionnaire/components/HelpSheet';
import { Providers } from '../src/providers';
import { renderDom } from './dom';

const sheet = (visible: boolean) => (
  <HelpSheet visible={visible} text="Защо питаме" onClose={() => undefined} />
);

/** axe aria-allowed-attr: aria-modal is allowed only on an element with a role such as dialog. */
function modalsWithoutRole(): Element[] {
  return Array.from(document.querySelectorAll('[aria-modal]')).filter(
    (el) => !el.getAttribute('role'),
  );
}

describe('the questionnaire help sheet on the web (MB19)', () => {
  it('has role="dialog" on every aria-modal element at once (no slide or fade that leaves it role-less)', () => {
    renderDom(sheet(true));
    expect(document.querySelectorAll('[aria-modal]').length).toBeGreaterThan(0);
    expect(modalsWithoutRole()).toEqual([]);
    expect(screen.getByTestId('help-sheet').getAttribute('role')).toBe('dialog');
  });

  it('leaves nothing behind when it is closed', () => {
    const view = renderDom(sheet(true));
    view.rerender(<Providers>{sheet(false)}</Providers>);
    expect(modalsWithoutRole()).toEqual([]);
    expect(screen.queryByTestId('help-sheet')).toBeNull();
  });
});
