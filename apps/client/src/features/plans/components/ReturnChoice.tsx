import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, Tap, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { planReturnsQuery } from '../api/planApi';
import type { PlanReturn } from '../model/plans';

/** The open tax years per country as one choice for a one-return plan (V42); nothing is chosen beforehand. */
export function ReturnChoice({
  chosen,
  onChoose,
}: Readonly<{ chosen: PlanReturn | undefined; onChoose: (next: PlanReturn) => void }>) {
  const { t } = useI18n();
  const colors = useColors();
  const { api } = useAuth();
  const query = useQuery(planReturnsQuery(api));
  const open = (query.data?.jurisdictions ?? []).filter((j) => j.status === 'open');
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('plans.checkout.return.title')}
      style={{ gap: space.sm }}
      testID="plan-checkout-return"
    >
      <Text variant="label" accessibilityRole="header">
        {t('plans.checkout.return.title')}
      </Text>
      {query.isPending ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {query.isError ? (
        <View style={{ gap: space.xs }}>
          <Text color={colors.error} accessibilityRole="alert" testID="plan-return-error">
            {t('plans.checkout.return.loadFailed')}
          </Text>
          <LinkButton
            testID="plan-return-retry"
            label={t('common.tryAgain')}
            onPress={() => {
              void query.refetch();
            }}
          />
        </View>
      ) : null}
      {open.map((j) => {
        const checked = chosen?.country === j.country && chosen.taxYear === j.taxYear;
        const label = `${j.country} · ${String(j.taxYear)}`;
        return (
          <Tap
            key={label}
            testID={`plan-return-${j.country}-${String(j.taxYear)}`}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            aria-checked={checked}
            accessibilityLabel={label}
            onPress={() => {
              onChoose({ country: j.country, taxYear: j.taxYear });
            }}
            style={{
              padding: space.md,
              borderRadius: radius.input,
              borderWidth: 1.5,
              borderColor: checked ? colors.brand : colors.outline,
              backgroundColor: checked ? colors.brandTint : colors.surface,
            }}
          >
            <Text>{label}</Text>
          </Tap>
        );
      })}
    </View>
  );
}
