import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';

export function Loading() {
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

export function LoadFailed({
  code,
  onRetry,
  onHome,
}: {
  code: string;
  onRetry: () => void;
  onHome: () => void;
}) {
  const { t, errorText } = useI18n();
  return (
    <Screen
      footer={
        <>
          <PrimaryButton testID="retry" label={t('common.tryAgain')} onPress={onRetry} />
          <LinkButton label={t('interview.home')} onPress={onHome} />
        </>
      }
    >
      <Text variant="title" accessibilityRole="header" testID="load-error">
        {errorText(code === 'network' ? 'network' : code)}
      </Text>
    </Screen>
  );
}

export function UpdateApp({ onHome }: { onHome: () => void }) {
  const { t } = useI18n();
  return (
    <Screen footer={<LinkButton label={t('interview.home')} onPress={onHome} />}>
      <Text variant="question" accessibilityRole="header" testID="update-app">
        {t('interview.updateTitle')}
      </Text>
      <Text>{t('interview.updateBody')}</Text>
    </Screen>
  );
}
