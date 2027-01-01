import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { hasStatus } from '../../../api/query/apiError';
import { fill } from '../../../documents/logic';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import { useFlag } from '../../flags/useFlag';
import { planClosingQuery } from '../api/planApi';
import { type EndingFlow, useEnding } from '../hooks/useEnding';
import { usePlanPurchases } from '../hooks/usePlanPurchases';
import { useWithdrawal, type WithdrawalFlow } from '../hooks/useWithdrawal';
import { type PlanClosingItem, type PlanMoney, type PlanPurchase } from '../model/plans';
import { EndContract } from './EndContract';
import { WithdrawalConfirm } from './WithdrawalConfirm';
import '../../../i18n/planCatalog';

function RefundLine({
  id,
  text,
  refund,
}: Readonly<{ id: string; text: string; refund: PlanMoney | undefined }>) {
  const { lang } = useI18n();
  if (!refund) return null;
  return (
    <Text testID={id}>
      {fill(text, { amount: formatMoney(refund.amount, refund.currency, lang) })}
    </Text>
  );
}

/** One plan that still runs or is owed money, with "withdraw" and "end" offered before the deletion. */
function ClosingItem({
  item,
  purchase,
  withdrawal,
  ending,
}: Readonly<{
  item: PlanClosingItem;
  purchase: PlanPurchase | undefined;
  withdrawal: WithdrawalFlow;
  ending: EndingFlow;
}>) {
  const { t } = useI18n();
  const name = fill(t('plans.row.name'), { plan: item.planKey });
  const confirming = withdrawal.confirmingId === item.id;
  return (
    <View role="group" aria-label={name} style={{ gap: space.xs }} testID={`closing-${item.id}`}>
      <Text variant="answer">{name}</Text>
      {item.canWithdraw ? (
        <RefundLine
          id="closing-refund-withdraw"
          text={t('plans.closing.ifWithdrawn')}
          refund={item.refundIfWithdrawn}
        />
      ) : null}
      {item.canEnd ? (
        <RefundLine
          id="closing-refund-end"
          text={t('plans.closing.ifEnded')}
          refund={item.refundIfEnded}
        />
      ) : null}
      {item.refundWaiting ? (
        <Text testID="closing-refund-waiting">{t('plans.closing.waiting')}</Text>
      ) : null}
      {item.canWithdraw && purchase && !confirming ? (
        <SecondaryButton
          testID={`closing-withdraw-${item.id}`}
          label={t('plans.withdraw.open')}
          onPress={() => {
            withdrawal.ask(item.id);
          }}
        />
      ) : null}
      {confirming && purchase ? (
        <WithdrawalConfirm
          purchase={purchase}
          busy={withdrawal.busy}
          onConfirm={withdrawal.confirm}
          onCancel={withdrawal.cancel}
        />
      ) : null}
      {item.canEnd ? <EndContract id={item.id} ending={ending} scope="closing" /> : null}
    </View>
  );
}

function ClosingList() {
  const { t } = useI18n();
  const colors = useColors();
  const { api } = useAuth();
  const query = useQuery(planClosingQuery(api));
  const purchases = usePlanPurchases(true);
  const withdrawal = useWithdrawal();
  const ending = useEnding();
  if (query.isError && !hasStatus(query.error, 403, 404)) {
    return (
      <View style={{ gap: space.xs }} testID="closing-unreadable">
        <Text color={colors.error} accessibilityRole="alert">
          {t('plans.closing.unreadable')}
        </Text>
        <LinkButton
          testID="closing-retry"
          label={t('common.tryAgain')}
          onPress={() => {
            void query.refetch();
          }}
        />
      </View>
    );
  }
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;
  const rows = purchases.state.status === 'ready' ? purchases.state.items : [];
  return (
    <View style={{ gap: space.md }} testID="closing-plans">
      <Text>{t('plans.closing.intro')}</Text>
      {items.map((item) => (
        <ClosingItem
          key={item.id}
          item={item}
          purchase={rows.find((p) => p.id === item.id)}
          withdrawal={withdrawal}
          ending={ending}
        />
      ))}
    </View>
  );
}

/**
 * Before the account is deleted (V42): running plans and refunds still owed, with withdrawal and ending offered first.
 * It never holds the deletion back; when the check cannot be read it says so.
 */
export function ClosingPlans() {
  const on = useFlag('billing.withdrawal');
  return on ? <ClosingList /> : null;
}
