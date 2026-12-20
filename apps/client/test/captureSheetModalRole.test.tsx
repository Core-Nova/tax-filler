// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CaptureSheet } from '../src/documents/CaptureSheet';
import { Providers } from '../src/providers';
import { renderDom } from './dom';

const sheet = (visible: boolean) => (
  <CaptureSheet
    visible={visible}
    caseId="c"
    docType={undefined}
    docTitle="Договор"
    onClose={() => undefined}
    onFile={() => undefined}
    onTyped={() => undefined}
  />
);

/** axe aria-allowed-attr: aria-modal is allowed only on an element with a role such as dialog. */
function modalsWithoutRole(): Element[] {
  return Array.from(document.querySelectorAll('[aria-modal]')).filter(
    (el) => !el.getAttribute('role'),
  );
}

describe('the add-a-document sheet on the web (MB19)', () => {
  it('has role="dialog" on every aria-modal element at once (no slide that leaves it role-less)', () => {
    // react-native-web gives the modal its role only after an animation has ended; the sheet has none on the web
    renderDom(sheet(true));
    expect(document.querySelectorAll('[aria-modal]').length).toBeGreaterThan(0);
    expect(modalsWithoutRole()).toEqual([]);
    expect(screen.getByTestId('capture-sheet').getAttribute('role')).toBe('dialog');
  });

  it('leaves nothing behind when it is closed', () => {
    const view = renderDom(sheet(true));
    view.rerender(<Providers>{sheet(false)}</Providers>);
    expect(modalsWithoutRole()).toEqual([]);
    expect(screen.queryByTestId('capture-sheet')).toBeNull();
  });
});
