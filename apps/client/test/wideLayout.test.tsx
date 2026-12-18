import { describe, expect, it } from 'vitest';
import { breakpoints, size } from '../src/theme/tokens';

/**
 * R06: at 1280, 1440 and 1920 the taxpayer screens keep their reading width from tokens. `Screen` caps a page at
 * the phone column from the tablet width (and at the wide column only where a screen asks for `wide`); the question
 * frame caps its column at the content width. The numbers must keep a line under about 80 characters at 17 px.
 */
describe('reading width', () => {
  const CHAR_PX = 8.5; // average Inter 17 px glyph, an estimate

  it.each([1280, 1440, 1920])('the page and question columns stay narrow at %i px', (width) => {
    expect(width).toBeGreaterThan(breakpoints.desktop);
    expect(size.phoneColumn).toBeLessThanOrEqual(size.contentWidth);
    expect((size.contentWidth - 2 * size.screenPadding) / CHAR_PX).toBeLessThanOrEqual(80);
    expect(size.wideColumn).toBeLessThanOrEqual(width);
  });

  it('a two-column wide page keeps each column readable', () => {
    const column = (size.wideColumn - 2 * size.screenPadding - 24) / 2;
    expect(column / CHAR_PX).toBeLessThanOrEqual(80);
  });
});
