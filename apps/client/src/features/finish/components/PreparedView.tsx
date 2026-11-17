import { View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';

/**
 * The return is prepared, not filed. The PDF buttons exist where the browser can open the address
 * (web); on a phone the note says so, until native sign-in with tokens lands.
 */
export function PreparedView({
  canOpenPdf,
  onView,
  onDownload,
  onHome,
}: {
  canOpenPdf: boolean;
  onView: () => void;
  onDownload: () => void;
  onHome: () => void;
}) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Screen
      footer={
        <>
          {canOpenPdf ? (
            <>
              <PrimaryButton testID="prepared-view" label={t('prepared.view')} onPress={onView} />
              <SecondaryButton
                testID="prepared-download"
                label={t('prepared.download')}
                onPress={onDownload}
              />
            </>
          ) : null}
          <LinkButton testID="home" label={t('interview.home')} onPress={onHome} />
        </>
      }
    >
      <View style={{ gap: space.lg }}>
        <Text variant="question" accessibilityRole="header" testID="prepared-title">
          {t('prepared.title')}
        </Text>
        <Text testID="prepared-not-filed">{t('prepared.notFiled')}</Text>
        {canOpenPdf ? null : (
          <Text color={colors.textSecondary} testID="prepared-native-note">
            {t('prepared.nativeNote')}
          </Text>
        )}
      </View>
    </Screen>
  );
}
