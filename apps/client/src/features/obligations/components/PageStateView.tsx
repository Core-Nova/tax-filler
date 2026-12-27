import { ActivityIndicator } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import type { ReadFailure } from '../hooks/readFailure';

/** Loading, not available for this year, or failed: said in words, with a way to try again where that can help. */
export function PageStateView({
  status,
  onRetry,
}: Readonly<{ status: 'loading' | ReadFailure; onRetry: () => void }>) {
  const { t } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  if (status === 'loading') {
    return (
      <ActivityIndicator
        testID="obligations-loading"
        color={colors.brand}
        accessibilityLabel={t('common.loading')}
      />
    );
  }
  if (status === 'unavailable') {
    return <Text testID="obligations-unavailable">{copyOf('obligations.unavailable')}</Text>;
  }
  return (
    <>
      <Text color={colors.error} accessibilityRole="alert" testID="obligations-error">
        {copyOf(status === 'offline' ? 'obligations.offline' : 'obligations.loadFailed')}
      </Text>
      <SecondaryButton testID="obligations-retry" label={t('common.tryAgain')} onPress={onRetry} />
    </>
  );
}
