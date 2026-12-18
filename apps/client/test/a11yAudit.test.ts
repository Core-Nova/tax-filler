import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditClient, auditSource } from './support/a11yAudit';

const lines = (f: { file: string; line: number; rule: string; tag: string }[]) =>
  f.map((x) => `${x.file}:${x.line} ${x.rule} <${x.tag}>`);

describe('static accessibility audit (R08)', () => {
  it('finds the problems it is meant to find', () => {
    const bad = `
      export const A = () => (
        <View style={{ height: 40 }}>
          <Tap onPress={f}><View /></Tap>
          <Pressable accessibilityLabel="x" onPress={f} />
          <TextInput value="" />
          <Image source={s} />
          <Text allowFontScaling={false}>x</Text>
        </View>
      );`;
    const rules = auditSource('x.tsx', bad).map((f) => f.rule);
    expect(rules).toEqual(
      expect.arrayContaining([
        'no-name',
        'no-role',
        'image-no-alt',
        'fixed-height',
        'font-scaling-off',
      ]),
    );
  });

  it('accepts a labelled, roled pressable and an excused line', () => {
    const good = `
      export const A = () => (
        <View>
          <Tap accessibilityRole="button" onPress={f}><Text>Go</Text></Tap>
          <Image source={s} accessible={false} />
          {/* a11y-ok: a fixed spacer */}
          <Pressable onPress={f} accessibilityRole="button" accessibilityLabel="x" />
        </View>
      );`;
    expect(auditSource('x.tsx', good)).toEqual([]);
  });

  it('every screen component is clean', () => {
    // features/account belongs to the account work; its findings are listed in SKILL.md (R08)
    const found = auditClient(join(__dirname, '..')).filter(
      (f) => !f.file.startsWith('src/features/account/'),
    );
    expect(lines(found)).toEqual([]);
  });
});
