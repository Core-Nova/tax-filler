import { describe, expect, it } from 'vitest';
import { AnswerTile } from '../src/components/AnswerTile';
import { tileAppearance } from '../src/components/answerTileStyle';
import { palette, radius, size, tileShadow, type } from '../src/theme/tokens';
import { html } from './render';

const noop = () => undefined;

describe('answer tile look per state', () => {
  const c = palette.light;

  it('rests as the Calm professional direction draws it: 64 high, 2px outline border, radius 8, a light shadow', () => {
    const a = tileAppearance({}, c);
    expect(a.minHeight).toBe(64);
    expect(a.minHeight).toBe(size.tile);
    expect(a.width).toBe('100%');
    expect(a.borderWidth).toBe(2);
    expect(a.borderColor).toBe('#858D9C');
    expect(a.borderRadius).toBe(8);
    expect(a.borderRadius).toBe(radius.tile);
    expect(a.backgroundColor).toBe(c.surface);
    expect(a.opacity).toBe(1);
    expect(a.boxShadow).toBe('0 1px 2px rgba(16, 24, 40, 0.05)');
    expect(a.shadowOffset).toEqual(tileShadow.shadowOffset);
    expect(a.shadowOpacity).toBe(0.05);
  });

  it('selected has the accent border and the accent wash', () => {
    const a = tileAppearance({ selected: true }, c);
    expect(a.borderColor).toBe('#2B59C3');
    expect(a.backgroundColor).toBe('#E8EEFB');
    expect(a.borderWidth).toBe(2);
  });

  it('pressed goes to the deeper accent border, also when selected', () => {
    expect(tileAppearance({ pressed: true }, c).borderColor).toBe('#22479C');
    expect(tileAppearance({ pressed: true, selected: true }, c).borderColor).toBe('#22479C');
    expect(tileAppearance({ pressed: true }, c).backgroundColor).toBe('#E8EEFB');
  });

  it('hover shows the brand border without filling', () => {
    const a = tileAppearance({ hovered: true }, c);
    expect(a.borderColor).toBe(c.brand);
    expect(a.backgroundColor).toBe(c.surface);
  });

  it('disabled is faded', () => {
    expect(tileAppearance({ disabled: true }, c).opacity).toBeLessThan(1);
  });

  it('the dark scheme uses Dim steel, Sky and the Sky wash', () => {
    const d = palette.dark;
    expect(tileAppearance({}, d).borderColor).toBe('#6B7486');
    expect(tileAppearance({ selected: true }, d).borderColor).toBe('#7096FF');
    expect(tileAppearance({ selected: true }, d).backgroundColor).toBe('#1C2745');
  });

  it('the label is Inter 18/24 Medium', () => {
    expect(type.tile).toEqual({ fontSize: 18, lineHeight: 24, fontFamily: 'Inter_500Medium' });
  });
});

describe('answer tile markup', () => {
  it('a single choice is a toggle button that announces its pressed state (aria-selected is not allowed on a button)', () => {
    const off = html(<AnswerTile label="Да" onPress={noop} testID="t" />);
    expect(off).toContain('role="button"');
    expect(off).toContain('aria-pressed="false"');
    expect(off).not.toContain('tile-tick');
    const on = html(<AnswerTile label="Да" onPress={noop} selected testID="t" />);
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain('data-testid="tile-tick"');
    expect(on).toContain('✓');
  });

  it('a multi choice is a checkbox with aria-checked, an empty ring when off and a tick when on', () => {
    const off = html(<AnswerTile label="Наем" multi onPress={noop} />);
    expect(off).toContain('role="checkbox"');
    expect(off).toContain('aria-checked="false"');
    expect(off).toContain('data-testid="tile-ring"');
    const on = html(<AnswerTile label="Наем" multi selected onPress={noop} />);
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain('data-testid="tile-tick"');
    expect(on).not.toContain('tile-ring');
  });

  it('keeps the accessible name given by the caller and falls back to the label', () => {
    expect(
      html(<AnswerTile label="Да" accessibilityLabel="Да, 1 от 2" onPress={noop} />),
    ).toContain('aria-label="Да, 1 от 2"');
    expect(html(<AnswerTile label="Да" onPress={noop} />)).toContain('aria-label="Да"');
  });

  it('the number key hint is next to the button, not inside it, so the visible text matches the name', () => {
    const out = html(<AnswerTile label="Да" hotkey={1} onPress={noop} testID="t" />);
    expect(out).toContain('data-testid="tile-hotkey"');
    const button = /<button[\s\S]*?<\/button>/.exec(out)?.[0] ?? '';
    expect(button).toContain('Да');
    expect(button).not.toContain('tile-hotkey');
  });

  it('a disabled tile is marked disabled', () => {
    const out = html(<AnswerTile label="Да" disabled onPress={noop} />);
    expect(out).toContain('aria-disabled="true"');
  });
});
