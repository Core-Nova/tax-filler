import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { hasStatus } from '../../../api/query/apiError';
import { useAuth, useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { saveTextFile } from '../../account';
import { planConfirmationQuery } from '../api/planApi';

/**
 * The confirmation of a contract as billing stored it when it was made (V42): read it here, or save it as a file (the
 * share sheet on a phone). The text is shown as it is.
 */
export function PlanConfirmationText({
  id,
  onClose,
}: Readonly<{ id: string; onClose: () => void }>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const { api } = useAuth();
  const query = useQuery(planConfirmationQuery(api, id, lang));
  const [saveFailed, setSaveFailed] = useState(false);
  const data = query.data;
  return (
    <View
      testID="plan-confirmation"
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.input,
        borderWidth: 1.5,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <Text variant="label" accessibilityRole="header" aria-level={2}>
        {t('plans.confirmation.title')}
      </Text>
      {query.isPending ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {query.isError ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-confirmation-error">
          {t(
            hasStatus(query.error, 404)
              ? 'plans.confirmation.notFound'
              : 'plans.confirmation.loadFailed',
          )}
        </Text>
      ) : null}
      {data ? (
        <>
          <Text testID="plan-confirmation-text">{data.text}</Text>
          <SecondaryButton
            testID="plan-confirmation-save"
            label={t('plans.confirmation.save')}
            onPress={() => {
              setSaveFailed(false);
              void saveTextFile(data.fileName, data.text, 'text/plain;charset=utf-8').catch(() => {
                setSaveFailed(true);
              });
            }}
          />
        </>
      ) : null}
      {saveFailed ? (
        <Text color={colors.error} accessibilityRole="alert">
          {t('plans.confirmation.saveFailed')}
        </Text>
      ) : null}
      <LinkButton
        testID="plan-confirmation-close"
        label={t('plans.confirmation.close')}
        onPress={onClose}
      />
    </View>
  );
}
