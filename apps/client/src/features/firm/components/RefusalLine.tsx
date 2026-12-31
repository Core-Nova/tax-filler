import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { BillingRefusal } from '../model/invoiceDocs';

/** Why billing-service refused, in words: the missing details, the lines, what is left to credit or the fields. */
export function RefusalLine({
  refusal,
  currency = '',
  onReload,
  testID,
}: Readonly<{
  refusal: BillingRefusal | null;
  currency?: string;
  onReload?: () => void;
  testID: string;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!refusal) return null;
  const values = {
    missing: (refusal.missing ?? []).map((field) => copyOf(`firm.bill.party.${field}`)).join(', '),
    lines: refusal.lines ?? '',
    amount: `${refusal.amount ?? ''} ${currency}`.trim(),
  };
  return (
    <View style={{ gap: space.xs }} accessibilityRole="alert" testID={testID}>
      <Text color={colors.error}>{copyOf(refusal.key, values)}</Text>
      {(refusal.fields ?? []).map(({ field, code }) => (
        <Text key={`${field}-${code}`} variant="caption" color={colors.error}>
          {copyOf(`firm.bill.field.${code}`, { field: copyOf(`firm.bill.fieldName.${field}`) })}
        </Text>
      ))}
      {refusal.reload && onReload ? (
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
