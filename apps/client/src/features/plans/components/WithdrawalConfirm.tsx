import { View } from 'react-native';
import { Area } from '../../../components/buttons';
import { LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { formatDate } from '../../../i18n/dates';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { type PlanPurchase, sofiaDay } from '../model/plans';

/**
 * The confirmation step of a withdrawal (ЗЗП чл. 52а [verify]): the statement in words (which contract, that the person
 * withdraws), what an early start means for the price, and a button that says what it does. Nothing is sent before it.
 */
export function WithdrawalConfirm({
  purchase,
  busy,
  onConfirm,
  onCancel,
}: Readonly<{
  purchase: PlanPurchase;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const statement = fill(t('plans.confirm.statement'), {
    plan: purchase.planKey,
    date: formatDate(sofiaDay(purchase.concludedAt), lang),
  });
  return (
    <Area name="plan-withdrawal-confirm">
      <View
        testID="plan-withdrawal-confirm"
        role="group"
        aria-label={t('plans.confirm.title')}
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
          {t('plans.confirm.title')}
        </Text>
        <Text testID="plan-withdrawal-statement">{statement}</Text>
        {purchase.earlyStart ? (
          <Text color={colors.textSecondary} testID="plan-withdrawal-prorata">
            {t('plans.confirm.proRata')}
          </Text>
        ) : null}
        <PrimaryButton
          testID="plan-withdrawal-yes"
          label={t('plans.confirm.yes')}
          loading={busy}
          onPress={onConfirm}
        />
        <LinkButton
          testID="plan-withdrawal-no"
          label={t('plans.confirm.no')}
          onPress={() => {
            if (!busy) onCancel();
          }}
        />
      </View>
    </Area>
  );
}
