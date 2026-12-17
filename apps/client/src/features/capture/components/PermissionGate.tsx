import { Linking, View } from 'react-native';
import { LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';

/**
 * Before the camera opens: says why it is needed and asks from a tap. Once the person has refused
 * for good, the only way on is the phone's settings, or choosing a file instead.
 */
export function PermissionGate({
  denied,
  onAllow,
  onChooseFile,
}: {
  denied: boolean;
  onAllow: () => void;
  onChooseFile: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View
      testID="scan-permission"
      style={{ flex: 1, justifyContent: 'center', gap: space.lg, padding: space.xl }}
    >
      <Text variant="title" accessibilityRole="header">
        {t('scan.permission.title')}
      </Text>
      <Text>{t(denied ? 'scan.permission.denied' : 'scan.permission.body')}</Text>
      {denied ? (
        <PrimaryButton
          testID="scan-open-settings"
          label={t('scan.permission.settings')}
          onPress={() => void Linking.openSettings()}
        />
      ) : (
        <PrimaryButton testID="scan-allow" label={t('scan.permission.allow')} onPress={onAllow} />
      )}
      <LinkButton
        testID="scan-choose-file"
        label={t('scan.permission.choose')}
        color={colors.brand}
        onPress={onChooseFile}
      />
    </View>
  );
}
