import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useAuth, useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import { planClosingQuery } from '../api/planApi';
import type { EndingFlow } from '../hooks/useEnding';
import { contractErrorKey } from '../model/plans';

/** The one confirmation: what ending pays back now, as billing says it, then "End the contract" or "Keep". */
function EndConfirm({ id, ending }: Readonly<{ id: string; ending: EndingFlow }>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const { api } = useAuth();
  const query = useQuery(planClosingQuery(api));
  const refund = query.data?.items.find((item) => item.id === id)?.refundIfEnded;
  return (
    <View
      testID="plan-end-confirm"
      role="group"
      aria-label={t('plans.end.title')}
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.input,
        borderWidth: 1.5,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {t('plans.end.title')}
      </Text>
      <Text>{t('plans.end.text')}</Text>
      {query.isFetching && !refund ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {refund ? (
        <Text testID="plan-end-refund">
          {fill(t('plans.end.refund'), {
            amount: formatMoney(refund.amount, refund.currency, lang),
          })}
        </Text>
      ) : null}
      {!refund && !query.isFetching ? (
        <Text color={colors.textSecondary} testID="plan-end-refund-unknown">
          {t('plans.end.refundUnknown')}
        </Text>
      ) : null}
      <PrimaryButton
        testID="plan-end-yes"
        label={t('plans.end.yes')}
        loading={ending.busy}
        disabled={query.isFetching && !refund}
        onPress={ending.confirm}
      />
      <LinkButton
        testID="plan-end-no"
        label={t('plans.confirm.no')}
        onPress={() => {
          if (!ending.busy) ending.cancel();
        }}
      />
    </View>
  );
}

/** "End the contract" of one purchase (V42), apart from deleting the account. `scope` keeps the test ids apart. */
export function EndContract({
  id,
  ending,
  scope = 'plan',
}: Readonly<{ id: string; ending: EndingFlow; scope?: 'plan' | 'closing' }>) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const failure = ending.error?.id === id ? ending.error.code : undefined;
  const key = failure ? contractErrorKey(failure) : undefined;
  return (
    <>
      {ending.confirmingId === id ? (
        <EndConfirm id={id} ending={ending} />
      ) : (
        <SecondaryButton
          testID={`${scope}-end-${id}`}
          label={t('plans.end.open')}
          onPress={() => {
            ending.ask(id);
          }}
        />
      )}
      {failure ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-end-error">
          {key ? t(key) : errorText(failure)}
        </Text>
      ) : null}
    </>
  );
}
