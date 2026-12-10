// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LinkButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Tap,
  Text,
} from '../src/components/ui';
import { size } from '../src/theme/tokens';
import { renderDom } from './dom';

const px = (v: string) => Number.parseFloat(v);

describe('tap targets (MB05)', () => {
  it('the minimum is 44 pt and the defaults are not below it', () => {
    expect(size.minTapTarget).toBe(44);
    expect(size.touchTarget).toBeGreaterThanOrEqual(size.minTapTarget);
    expect(size.primaryButton).toBeGreaterThanOrEqual(size.minTapTarget);
  });

  it('Tap gives a small pressable at least 44 by 44, whether style is an object or a function', () => {
    renderDom(
      <>
        <Tap testID="obj" style={{ width: 10, height: 10 }} />
        <Tap testID="fn" style={() => ({ width: 10, height: 10 })} />
      </>,
    );
    for (const id of ['obj', 'fn']) {
      const style = screen.getByTestId(id).style;
      expect(px(style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(px(style.minWidth)).toBeGreaterThanOrEqual(44);
    }
  });

  it('the stock buttons keep the minimum hit area', () => {
    renderDom(
      <>
        <PrimaryButton testID="p" label="A" onPress={() => undefined} />
        <SecondaryButton testID="s" label="B" onPress={() => undefined} />
        <LinkButton testID="l" label="C" onPress={() => undefined} />
      </>,
    );
    for (const id of ['p', 's', 'l']) {
      expect(px(screen.getByTestId(id).style.minHeight)).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('Screen wrapper (MB05)', () => {
  it('avoids the keyboard and does not scroll by default', () => {
    renderDom(
      <Screen>
        <Text>x</Text>
      </Screen>,
    );
    expect(screen.getByTestId('screen-keyboard-avoiding')).toBeTruthy();
    expect(screen.queryByTestId('screen-scroll')).toBeNull();
  });

  it('scroll turns the body into a scroll view for forms', () => {
    renderDom(
      <Screen scroll>
        <Text>x</Text>
      </Screen>,
    );
    expect(screen.getByTestId('screen-scroll')).toBeTruthy();
  });
});

describe('app config (MB05)', () => {
  it('declares the taxfiller:// deep-link scheme', () => {
    const config = JSON.parse(readFileSync(join(__dirname, '..', 'app.json'), 'utf8')) as {
      expo: { scheme: string };
    };
    expect(config.expo.scheme).toBe('taxfiller');
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('design tokens only (MB07)', () => {
  const src = join(__dirname, '..', 'src');
  const colour = /(['"`])(#[0-9a-fA-F]{3,8}|(?:rgb|hsl)a?\()/;

  it('no hard-coded colour outside src/theme', () => {
    const offenders = sourceFiles(src)
      .filter((f) => !relative(src, f).startsWith(`theme${sep}`))
      .filter((f) => colour.test(readFileSync(f, 'utf8')))
      .map((f) => relative(src, f));
    expect(offenders).toEqual([]);
  });

  it('no raw Pressable outside components/ui.tsx', () => {
    const offenders = sourceFiles(src)
      .filter((f) => !f.endsWith(`components${sep}ui.tsx`))
      .filter((f) => /<Pressable\b/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(src, f));
    expect(offenders).toEqual([]);
  });
});
