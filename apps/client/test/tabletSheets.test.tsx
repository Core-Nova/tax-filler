// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { Dimensions } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShortcutsDialog } from '../src/components/ShortcutsHost';
import { CaptureSheet } from '../src/documents/CaptureSheet';
import { HelpSheet } from '../src/features/questionnaire/components/HelpSheet';
import { StageDrawer } from '../src/features/questionnaire/components/StageDrawer';
import { breakpoints, size } from '../src/theme/tokens';
import { screenColumn } from '../src/components/ui';
import { renderDom } from './dom';

const noop = () => undefined;

/** R05: tablet widths (portrait, landscape, 834 x 1194, an iPad split view at 600). */
const TABLET_WIDTHS = [600, 768, 834, 1024, 1180];

function windowIs(width: number, height: number) {
  const real = Dimensions.get.bind(Dimensions);
  vi.spyOn(Dimensions, 'get').mockImplementation(
    (name) => (name === 'window' ? { ...real(name), width, height } : real(name)) as never,
  );
}

beforeEach(() => vi.stubGlobal('scrollTo', () => undefined));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Pixels in a style value ("560px"), or undefined for "100%" and "none". */
function px(value: string): number | undefined {
  const m = /^(\d+(\.\d+)?)px$/.exec(value);
  return m ? Number(m[1]) : undefined;
}

/** A dialog box has a cap in pixels: a width or a max width, so it cannot stretch across a tablet. */
function capOf(testId: string): number | undefined {
  const el = screen.getByTestId(testId);
  const css = getComputedStyle(el);
  const caps = [px(el.style.width), px(css.width), px(el.style.maxWidth), px(css.maxWidth)];
  return caps.find((c) => c !== undefined);
}

function renderSheets() {
  renderDom(
    <>
      <HelpSheet visible text="Text" onClose={noop} />
      <ShortcutsDialog visible onClose={noop} />
      <CaptureSheet
        visible
        caseId="c1"
        docType="payslip"
        docTitle="Payslip"
        onClose={noop}
        onFile={noop}
        onTyped={noop}
      />
      <StageDrawer visible entries={[]} onOpen={noop} onClose={noop} />
    </>,
  );
}

describe('sheets and dialogs on a tablet', () => {
  for (const width of TABLET_WIDTHS) {
    it(`${width} px: every sheet, dialog and drawer has a width cap`, () => {
      windowIs(width, 900);
      renderSheets();
      for (const id of ['help-sheet', 'shortcuts-dialog', 'capture-sheet', 'stage-drawer']) {
        const cap = capOf(id);
        expect(cap, `${id} at ${width}`).toBeDefined();
        // a bottom sheet or centred dialog is at most the phone column; panels from the side are narrower still
        expect(cap, `${id} at ${width}`).toBeLessThanOrEqual(size.phoneColumn);
      }
    });
  }

  it('starts the tablet layouts at the tablet breakpoint, below the side panel of the help sheet', () => {
    expect(breakpoints.tablet).toBeLessThan(breakpoints.desktop);
    expect(size.phoneColumn).toBeLessThan(breakpoints.desktop);
  });
});

describe('page column by width (Screen)', () => {
  it('has no cap on a phone', () => {
    expect(screenColumn(375, false)).toBeUndefined();
    expect(screenColumn(599, true)).toBeUndefined();
  });

  it('caps a normal page at the phone column from the tablet width', () => {
    for (const width of [600, 768, 834, 1024, 1920])
      expect(screenColumn(width, false)).toBe(size.phoneColumn);
  });

  it('caps a wide page at the tablet column on a tablet and at the wide column from the desktop width', () => {
    for (const width of [600, 768, 834, 1023])
      expect(screenColumn(width, true)).toBe(size.tabletColumn);
    for (const width of [1024, 1440, 1920]) expect(screenColumn(width, true)).toBe(size.wideColumn);
  });

  it('keeps the tablet column between the phone column and the wide column', () => {
    expect(size.tabletColumn).toBeGreaterThan(size.phoneColumn);
    expect(size.tabletColumn).toBeLessThan(size.wideColumn);
    // a portrait iPad (834) leaves visible margins instead of running edge to edge
    expect(834 - 2 * size.screenPadding).toBeGreaterThan(size.tabletColumn);
  });
});
