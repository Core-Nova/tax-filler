import { describe, expect, it } from 'vitest';
import { ReviewView } from '../src/features/finish/components/ReviewView';
import { printCss } from '../src/web/print';
import { CASE, reviewOf } from './finishFixtures';
import { html } from './render';

const noop = () => undefined;
const props = (review = reviewOf()) => ({
  review,
  ticked: [],
  busy: false,
  onToggle: noop,
  onEdit: noop,
  onPrepare: noop,
  onFinish: noop,
  onOpenPrepared: noop,
  onHome: noop,
});

/** The rule block inside `@media print`. */
const printBlock = () => printCss().slice(printCss().indexOf('@media print'));

describe('print stylesheet (R06)', () => {
  it('prints on A4 and hides navigation, buttons and the guide', () => {
    const css = printBlock();
    expect(css).toContain('size: A4');
    const hide = css.slice(css.indexOf('[data-print="hide"]'), css.indexOf('display: none'));
    for (const selector of [
      'nav',
      '[role="tablist"]',
      'button',
      '[role="button"]',
      '[role="link"]',
      '[data-testid^="guide"]',
    ]) {
      expect(hide).toContain(selector);
    }
  });

  it('shows the print-only header, opens scroll areas and keeps sections whole', () => {
    const css = printBlock();
    expect(css).toMatch(/\[data-print="only"\] \{ display: flex/);
    expect(css).toContain('overflow: visible');
    expect(css).toContain('break-inside: avoid');
    expect(css).toContain('break-before: page');
    expect(printCss()).toMatch(/^\s*\[data-print="only"\] \{ display: none/);
  });

  it('uses ink on paper, not the theme colours', () => {
    expect(printBlock()).toContain('#151A24');
    expect(printBlock()).toContain('#FFFFFF');
  });
});

describe('review for print', () => {
  it('has the print button, the year and the draft line while not filed', () => {
    const out = html(<ReviewView {...props()} width={400} />);
    expect(out).toContain('data-testid="review-print"');
    expect(out).toContain('data-testid="review-print-header"');
    expect(out).toContain('data-print="only"');
    expect(out).toContain('2026');
    expect(out).toContain('data-testid="review-print-draft"');
    expect(out).toContain('Чернова, не е подадена');
  });

  it('has no draft line once filed, and marks the button as not printed', () => {
    const filed = reviewOf({ case: { ...CASE, status: 'filed' } });
    const out = html(<ReviewView {...props(filed)} width={1280} />);
    expect(out).not.toContain('review-print-draft');
    const at = out.indexOf('data-testid="review-print"');
    expect(out.lastIndexOf('data-print="hide"', at)).toBeGreaterThan(
      out.lastIndexOf('data-print="page"', at),
    );
  });

  it('writes the amount in full with its currency', () => {
    const out = html(<ReviewView {...props()} width={400} />);
    expect(out).toMatch(/412,50\s*€/);
  });
});
