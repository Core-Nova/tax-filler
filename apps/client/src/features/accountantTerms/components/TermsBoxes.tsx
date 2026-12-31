import { useRouter } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import { legalPath } from '../../legal';
import type { TermsChoice } from '../hooks/useTermsChoice';

/**
 * The acceptance block (V46): one unticked box per document with a link to its text and the version shown. The link
 * pushes the public legal page, so what was typed stays on the screen below it.
 */
export function TermsBoxes({ choice }: Readonly<{ choice: TermsChoice }>) {
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const { shown } = choice;
  if (shown.status === 'loading') {
    return <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />;
  }
  if (shown.status === 'error') {
    return (
      <View style={{ gap: space.sm }}>
        <Text color={colors.error} accessibilityRole="alert" testID="terms-load-error">
          {t('terms.loadFailed')}
        </Text>
        <LinkButton testID="terms-retry" label={t('common.tryAgain')} onPress={choice.reload} />
      </View>
    );
  }
  return (
    <View style={{ gap: space.md }} testID="terms-boxes">
      {choice.isOutdated ? (
        <Text color={colors.error} accessibilityRole="alert" testID="terms-outdated">
          {t('terms.outdated')}
        </Text>
      ) : null}
      {choice.documents.map((document) => (
        <View key={document} style={{ gap: space.xs }}>
          <LinkButton
            testID={`terms-read-${document}`}
            align="flex-start"
            label={fill(t(`terms.read.${document}`), { version: shown.versions[document] ?? '' })}
            onPress={() => {
              router.push(toHref(legalPath(document)));
            }}
          />
          <AckCheckbox
            testID={`terms-accept-${document}`}
            label={t(`terms.accept.${document}`)}
            checked={choice.checked.has(document)}
            onToggle={() => {
              choice.toggle(document);
            }}
            {...(choice.asked && !choice.checked.has(document)
              ? { error: t('terms.missing') }
              : {})}
          />
        </View>
      ))}
    </View>
  );
}
