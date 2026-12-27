import { ActivityIndicator } from 'react-native';
import type { ReadFailure } from '../api/query/readFailure';
import { useColors, useI18n } from '../providers';
import { SecondaryButton, Text } from './ui';

interface PageStateTexts {
  unavailable: string;
  offline: string;
  failed: string;
}

/** Loading, not available for this year, or failed: said in words, with a way to try again where that can help. */
export function PageState({
  status,
  texts,
  name,
  onRetry,
}: Readonly<{
  status: 'loading' | ReadFailure;
  texts: PageStateTexts;
  /** The start of the test ids: `<name>-loading`, `-unavailable`, `-error`, `-retry`. */
  name: string;
  onRetry: () => void;
}>) {
  const { t } = useI18n();
  const colors = useColors();
  if (status === 'loading') {
    return (
      <ActivityIndicator
        testID={`${name}-loading`}
        color={colors.brand}
        accessibilityLabel={t('common.loading')}
      />
    );
  }
  if (status === 'unavailable') {
    return <Text testID={`${name}-unavailable`}>{texts.unavailable}</Text>;
  }
  return (
    <>
      <Text color={colors.error} accessibilityRole="alert" testID={`${name}-error`}>
        {status === 'offline' ? texts.offline : texts.failed}
      </Text>
      <SecondaryButton testID={`${name}-retry`} label={t('common.tryAgain')} onPress={onRetry} />
    </>
  );
}
