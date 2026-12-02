import { Linking } from 'react-native';
import { PrimaryButton, Screen, Text } from '../components/ui';
import { clientInfo } from '../features/update/model/clientInfo';
import { storeUrl } from '../features/update/model/storeLink';
import { useI18n } from '../providers';

/** A phone opens its store page; the web app reloads to get the new build. */
function update(url: string | null): void {
  if (url) void Linking.openURL(url);
  else window.location.reload();
}

/**
 * Shown when the BFF answers 426 `client_update_required` (PV16): this version is older than the
 * minimum for its platform. A phone opens its store page; the web app reloads to get the new build.
 */
export default function UpdateApp() {
  const { t } = useI18n();
  const { platform } = clientInfo();
  const url = storeUrl(platform, {
    // Expo inlines only direct `process.env.EXPO_PUBLIC_*` reads
    EXPO_PUBLIC_STORE_URL_IOS: process.env.EXPO_PUBLIC_STORE_URL_IOS,
    EXPO_PUBLIC_STORE_URL_ANDROID: process.env.EXPO_PUBLIC_STORE_URL_ANDROID,
  });
  return (
    <Screen
      footer={
        <PrimaryButton
          testID="update-action"
          label={url ? t('update.store') : t('update.reload')}
          onPress={() => update(url)}
        />
      }
    >
      <Text variant="question" accessibilityRole="header" testID="update-title">
        {t('update.title')}
      </Text>
      <Text testID="update-body">{t('update.body')}</Text>
    </Screen>
  );
}
