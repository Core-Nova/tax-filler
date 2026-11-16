import { Pressable, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { size, space } from '../../../theme/tokens';

/** Top strip on the questionnaire: a calm security note on the left and "Help" on the right. */
export function ReassuranceStrip({ helpOpen, onHelp }: { helpOpen: boolean; onHelp: () => void }) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View testID="reassurance-strip" style={{ backgroundColor: colors.brandTint, width: '100%' }}>
      <View
        style={{
          width: '100%',
          maxWidth: size.phoneColumn,
          alignSelf: 'center',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: size.screenPadding,
          paddingVertical: space.sm,
        }}
      >
        <Text variant="caption" testID="secure-note">
          {t('interview.secure')}
        </Text>
        <Pressable
          testID="help-top"
          accessibilityRole="link"
          accessibilityState={{ expanded: helpOpen }}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 0 }}
          onPress={onHelp}
        >
          <Text variant="caption" color={colors.brand} style={{ fontFamily: 'Inter_500Medium' }}>
            {t('interview.helpTop')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
