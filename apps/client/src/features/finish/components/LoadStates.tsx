import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';

export function LoadingView() {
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

/** A screen that could not load: the problem in words, a retry, and a way home. */
export function ErrorView({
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
          <LinkButton testID="home" label={t('interview.home')} onPress={onHome} />
        </>
      }
    >
      <Text variant="title" accessibilityRole="header" testID="load-error">
        {errorText(code)}
      </Text>
    </Screen>
  );
}
