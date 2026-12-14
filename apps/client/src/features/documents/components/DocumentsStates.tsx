import { useRouter } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';

/** The documents page while the first read is in flight. */
export function DocumentsLoading() {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      </View>
    </Screen>
  );
}

/** The first read failed: the reason, "Try again" and the way home. */
export function DocumentsLoadFailed({ code, onRetry }: { code: string; onRetry: () => void }) {
  const router = useRouter();
  const { t, errorText } = useI18n();
  return (
    <Screen
      footer={
        <>
          <PrimaryButton testID="retry" label={t('common.tryAgain')} onPress={onRetry} />
          <LinkButton label={t('interview.home')} onPress={() => router.replace('/')} />
        </>
      }
    >
      <Text variant="title" accessibilityRole="header" testID="load-error">
        {errorText(code)}
      </Text>
    </Screen>
  );
}
