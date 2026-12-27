import type { ObligationAmountHint } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { amountWords } from '../model/words';

/** "Check with an accountant": something in this entry was not checked against the primary source. */
export function CheckMark({ testID }: Readonly<{ testID?: string }>) {
  const copyOf = useCopy();
  return (
    <Mark label={copyOf('obligations.check')} tone="warning" {...(testID ? { testID } : {})} />
  );
}

export function Mark({
  label,
  tone,
  testID,
}: Readonly<{ label: string; tone: 'warning' | 'quiet'; testID?: string }>) {
  const colors = useColors();
  const warning = tone === 'warning';
  return (
    <View
      {...(testID ? { testID } : {})}
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: space.sm,
        paddingVertical: space.xs,
        borderRadius: radius.pill,
        backgroundColor: warning ? colors.goodNewsTint : colors.surfaceMuted,
      }}
    >
      <Text variant="caption" color={warning ? colors.warning : colors.textSecondary}>
        {label}
      </Text>
    </View>
  );
}

/** The amounts of the rule pack beside a question or an obligation: the name, the number, and a mark when unchecked. */
export function Amounts({
  amounts,
  testID,
}: Readonly<{ amounts: ObligationAmountHint[]; testID: string }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  if (amounts.length === 0) return null;
  return (
    <View testID={testID} style={{ gap: space.xs }}>
      {amounts.map((a) => (
        <Text key={a.key} variant="label" testID={`amount-${a.key}`}>
          {`${localText(a.title, lang)}: ${amountWords(a, lang)}`}
        </Text>
      ))}
      {amounts.some((a) => a.verify) ? (
        <Text variant="caption" color={colors.warning} testID={`${testID}-check`}>
          {copyOf('obligations.checkAmount')}
        </Text>
      ) : null}
    </View>
  );
}
