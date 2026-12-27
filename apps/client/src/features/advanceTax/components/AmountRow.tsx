import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { moneyWords } from '../../../i18n/money';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';

/** A name and its amount on one line; the amount moves under the name when there is no room. */
export function AmountRow({
  label,
  amount,
  currency,
  strong,
  testID,
}: Readonly<{
  label: string;
  amount: string;
  currency: string;
  strong?: boolean;
  testID?: string;
}>) {
  const { lang } = useI18n();
  const variant = strong ? 'answer' : 'body';
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        columnGap: space.lg,
      }}
      {...(testID ? { testID } : {})}
    >
      <Text variant={variant} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Text variant={variant}>{moneyWords(amount, currency, lang)}</Text>
    </View>
  );
}
