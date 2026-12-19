import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type FeeLetter, feeLetterRows } from '../model/feeLetter';

/**
 * The fee-change letter, read-only: per line the service, the period, the old and the new fee and the day the new
 * fee applies from; a draft says so. Used by the firm's proposal screen and by the client portal.
 */
export function FeeLetterView({
  letter,
  serviceName,
}: Readonly<{
  letter: FeeLetter;
  serviceName?: (key: string) => string;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const rows = feeLetterRows(letter, lang, serviceName);
  return (
    <View style={{ gap: space.sm }} testID={`fee-letter-${letter.proposalId}`}>
      <Text variant="label" testID="fee-letter-state">
        {copyOf(`feeLetter.status.${letter.status}`)}
      </Text>
      {rows.map((row) => (
        <View key={row.key} style={{ gap: space.xs }} testID={`fee-letter-line-${row.key}`}>
          <Text variant="answer">{row.service}</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {row.period.to
              ? copyOf('feeLetter.period', { from: row.period.from, to: row.period.to })
              : copyOf('feeLetter.periodOpen', { from: row.period.from })}
          </Text>
          <Text>{copyOf('feeLetter.previous', { fee: row.previousFee })}</Text>
          <Text variant="answer">{copyOf('feeLetter.new', { fee: row.newFee })}</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('feeLetter.appliesFrom', { date: row.appliesFrom })}
          </Text>
        </View>
      ))}
    </View>
  );
}
