import type { ReactNode } from 'react';
import { View } from 'react-native';
import { LinkButton, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { radius, space, stroke } from '../../../../theme/tokens';
import type { CallNotice } from '../model/notices';
import type { BgEn } from '../model/scope';

/** Why the last call was refused, with what is behind it and "Reload" when somebody else changed the record. */
export function NoticeLine({
  notice,
  wordOf,
  onReload,
  testID,
}: Readonly<{
  notice: CallNotice | null;
  /** A code behind the refusal in words. */
  wordOf: (code: string, notice: CallNotice) => string;
  onReload: (() => void) | undefined;
  testID: string;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!notice) return null;
  return (
    <View accessibilityRole="alert" style={{ gap: space.xs }} testID={testID}>
      <Text color={colors.error}>{copyOf(notice.key, notice.values)}</Text>
      {notice.missing.map((code) => (
        <Text key={code} variant="label">{`• ${wordOf(code, notice)}`}</Text>
      ))}
      {notice.reload && onReload ? (
        <LinkButton
          align="flex-start"
          testID={`${testID}-reload`}
          label={copyOf('firm.reload')}
          onPress={onReload}
        />
      ) : null}
    </View>
  );
}

type Tone = 'info' | 'warning' | 'error' | 'success';

/** A boxed remark. Its first word says how serious it is, so the colour is never the only sign. */
export function Remark({
  tone,
  children,
  testID,
}: Readonly<{ tone: Tone; children: ReactNode; testID?: string }>) {
  const colors = useColors();
  const edge = {
    info: colors.border,
    warning: colors.warning,
    error: colors.error,
    success: colors.success,
  }[tone];
  return (
    <View
      testID={testID}
      style={{
        gap: space.xs,
        padding: space.md,
        borderRadius: radius.input,
        borderWidth: stroke.hairline,
        borderLeftWidth: stroke.frame,
        borderColor: edge,
        backgroundColor: colors.surface,
      }}
    >
      {children}
    </View>
  );
}

/** Label and value of a fact, side by side while there is room. */
export function Fact({
  label,
  value,
  testID,
}: Readonly<{ label: string; value: ReactNode; testID?: string }>) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm }} testID={testID}>
      <Text variant="label" color={colors.textSecondary}>{`${label}: `}</Text>
      {typeof value === 'string' ? <Text variant="label">{value}</Text> : value}
    </View>
  );
}

/** A last day of the rule pack: the day it falls on, the day the law names, and whether the rule is confirmed. */
interface LastDay {
  date: string;
  statutory: string;
  verify: boolean;
}

/** The last day of a month; a day moved by a holiday says so, and one not confirmed in a source says that too. */
export function DueText({
  due,
  late,
  testID = 'vat-due',
}: Readonly<{ due: LastDay | null; late: boolean; testID?: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  if (!due) {
    return (
      <Text variant="label" color={colors.textSecondary} testID={testID}>
        {copyOf('firm.vat.due.unknown')}
      </Text>
    );
  }
  const date = formatDate(due.date, lang);
  const text = [
    copyOf(late ? 'firm.vat.due.late' : 'firm.vat.due.on', { date }),
    due.statutory === due.date
      ? ''
      : copyOf('firm.vat.due.moved', { date: formatDate(due.statutory, lang) }),
    due.verify ? copyOf('firm.vat.verify.short') : '',
  ];
  return (
    // beside the name of the company it takes a second line on a phone instead of running off the edge
    <Text
      variant="label"
      color={late ? colors.error : colors.text}
      style={{ flexShrink: 1 }}
      testID={testID}
    >
      {text.filter(Boolean).join(' ')}
    </Text>
  );
}

/** What the rules are not sure of or did not check, in tax-engine's own words. */
export function NoteList({
  notes,
  testID,
}: Readonly<{ notes: { key: string; text: BgEn }[]; testID: string }>) {
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.xs }} accessibilityRole="list" testID={testID}>
      {notes.map((note) => (
        <View key={note.key} accessibilityRole="listitem">
          <Text variant="label">{`• ${note.text[lang]}`}</Text>
        </View>
      ))}
    </View>
  );
}
