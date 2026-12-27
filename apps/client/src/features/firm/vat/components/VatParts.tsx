import type { ReactNode } from 'react';
import { View } from 'react-native';
import { LinkButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { formatDate } from '../../../../i18n/dates';
import { useColors, useI18n } from '../../../../providers';
import { radius, space, stroke } from '../../../../theme/tokens';
import { missingKey } from '../model/months';
import type { VatNotice } from '../model/notices';
import type { VatDue } from '../model/types';

/** Why the last call was refused, with what is missing and "Reload" when somebody else changed the record. */
export function VatNoticeLine({
  notice,
  onReload,
  testID = 'vat-notice',
}: Readonly<{ notice: VatNotice | null; onReload?: () => void; testID?: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!notice) return null;
  return (
    <View accessibilityRole="alert" style={{ gap: space.xs }} testID={testID}>
      <Text color={colors.error}>{copyOf(notice.key)}</Text>
      {notice.missing.map((code) => (
        <Text key={code} variant="label">{`• ${copyOf(missingKey(code), { n: '' })}`}</Text>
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

/** The last day of a return; a day moved by a holiday says so, and one not confirmed in a source says that too. */
export function DueText({ due, late }: Readonly<{ due: VatDue | null; late: boolean }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  if (!due) {
    return (
      <Text variant="label" color={colors.textSecondary} testID="vat-due">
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
    <Text variant="label" color={late ? colors.error : colors.text} testID="vat-due">
      {text.filter(Boolean).join(' ')}
    </Text>
  );
}
