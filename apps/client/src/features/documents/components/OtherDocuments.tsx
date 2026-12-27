import { View } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';

/**
 * The end of "Other documents" (TX21): any document may be added, its type is chosen from the picker. The documents already
 * there are the `extra` group above; without one this part brings the heading itself.
 */
export function OtherDocuments({
  headed,
  onAdd,
}: Readonly<{ headed: boolean; onAdd: () => void }>) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="other-documents">
      {headed ? null : (
        <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
          {t('doctype.others.title')}
        </Text>
      )}
      <Text color={colors.textSecondary}>{t('doctype.others.intro')}</Text>
      <SecondaryButton
        testID="add-something-else"
        label={t('doctype.others.add')}
        onPress={onAdd}
      />
    </View>
  );
}
