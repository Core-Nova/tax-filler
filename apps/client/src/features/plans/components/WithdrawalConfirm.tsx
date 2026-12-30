import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Area } from '../../../components/buttons';
import { Field, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { formatDate } from '../../../i18n/dates';
import { useAuth, useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { accountEmailQuery } from '../api/planApi';
import { type PlanPurchase, nameProblem, sofiaDay, statementName } from '../model/plans';

const MAX_NAME = 120;

/** The statement in the person's words: who, which contract and where the confirmation goes (ЗЗП чл. 52а, ал. 3). */
function Statement({ purchase, name }: Readonly<{ purchase: PlanPurchase; name: string }>) {
  const { t, lang } = useI18n();
  const { api } = useAuth();
  const { data } = useQuery(accountEmailQuery(api));
  return (
    <Text testID="plan-withdrawal-statement">
      {fill(t('plans.confirm.statement'), {
        name: statementName(name) || '…',
        plan: purchase.planKey,
        date: formatDate(sofiaDay(purchase.concludedAt), lang),
        // the address is the account's either way: a failed read never stands between a person and the withdrawal
        email: data?.email ?? t('plans.confirm.accountEmail'),
      })}
    </Text>
  );
}

/**
 * The confirmation step of a withdrawal (ЗЗП чл. 52а [verify]): the person gives their name and reads the statement (who
 * withdraws, from which contract, the address for the confirmation), what an early start means for the price, and a
 * button that says what it does. Nothing is sent before it.
 */
export function WithdrawalConfirm({
  purchase,
  busy,
  onConfirm,
  onCancel,
}: Readonly<{
  purchase: PlanPurchase;
  busy: boolean;
  onConfirm: (name: string) => void;
  onCancel: () => void;
}>) {
  const { t } = useI18n();
  const colors = useColors();
  const [name, setName] = useState('');
  const [pressed, setPressed] = useState(false);
  const problem = nameProblem(name);
  const confirm = useCallback(() => {
    setPressed(true);
    if (!nameProblem(name)) onConfirm(name);
  }, [name, onConfirm]);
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
        <Field
          testID="plan-withdrawal-name"
          label={t('plans.confirm.name')}
          value={name}
          onChangeText={setName}
          autoComplete="name"
          autoCapitalize="words"
          maxLength={MAX_NAME}
          {...(pressed && problem ? { error: t(problem) } : {})}
        />
        <Statement purchase={purchase} name={name} />
        <Text variant="caption" color={colors.textSecondary}>
          {t('plans.confirm.emailHint')}
        </Text>
        {purchase.earlyStart ? (
          <Text color={colors.textSecondary} testID="plan-withdrawal-prorata">
            {t('plans.confirm.proRata')}
          </Text>
        ) : null}
        <PrimaryButton
          testID="plan-withdrawal-yes"
          label={t('plans.confirm.yes')}
          loading={busy}
          onPress={confirm}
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
