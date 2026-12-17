import { ActivityIndicator, View } from 'react-native';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { TierState } from '../hooks/useAccountTier';
import { type AccountTier, showsDowngrade, showsUpgrade, tierLineKey } from '../model/tier';

export interface TierSectionProps {
  state: TierState;
  confirming: boolean;
  busy: boolean;
  /** The downgrade just went through. */
  done: boolean;
  error: string | undefined;
  /** Opens "Become an accountant" (the upgrade request); absent while the flag `accountant.network` is off. */
  onUpgrade?: (() => void) | undefined;
  onAskDowngrade: () => void;
  onCancelDowngrade: () => void;
  onDowngrade: () => void;
  onRetry: () => void;
}

/** The way back to personal: a button, then a confirmation that says what changes. */
function Downgrade({
  confirming,
  busy,
  onAskDowngrade,
  onCancelDowngrade,
  onDowngrade,
}: Pick<
  TierSectionProps,
  'confirming' | 'busy' | 'onAskDowngrade' | 'onCancelDowngrade' | 'onDowngrade'
>) {
  const { t } = useI18n();
  if (!confirming) {
    return (
      <SecondaryButton
        testID="tier-downgrade"
        label={t('account.tier.downgrade')}
        onPress={onAskDowngrade}
      />
    );
  }
  return (
    <View style={{ gap: space.sm }} testID="tier-downgrade-confirm">
      <Text>{t('account.tier.downgradeConfirm')}</Text>
      <SecondaryButton
        testID="tier-downgrade-yes"
        label={t('account.tier.downgradeYes')}
        onPress={() => {
          if (!busy) onDowngrade();
        }}
      />
      <LinkButton
        testID="tier-downgrade-cancel"
        label={t('account.tier.cancel')}
        onPress={onCancelDowngrade}
      />
    </View>
  );
}

function Ready({ view, ...props }: { view: AccountTier } & Omit<TierSectionProps, 'state'>) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  return (
    <>
      <Text testID="tier-line">{t(tierLineKey(view))}</Text>
      {props.done ? <Text testID="tier-done">{t('account.tier.done')}</Text> : null}
      {showsUpgrade(view) && props.onUpgrade ? (
        <SecondaryButton
          testID="open-accountant-profile"
          label={t('account.accountant.open')}
          onPress={props.onUpgrade}
        />
      ) : null}
      {showsDowngrade(view) ? <Downgrade {...props} /> : null}
      {props.error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="tier-error">
          {errorText(props.error)}
        </Text>
      ) : null}
    </>
  );
}

/** "Account type" (AC02): personal or accountant, the way to become an accountant and the way back. */
export function TierSection({ state, ...props }: TierSectionProps) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="tier-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.tier.title')}
      </Text>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {state.status === 'error' ? (
        <View style={{ gap: space.sm }}>
          <Text color={colors.error} accessibilityRole="alert" testID="tier-load-error">
            {t('account.tier.loadFailed')}
          </Text>
          <LinkButton testID="tier-retry" label={t('common.tryAgain')} onPress={props.onRetry} />
        </View>
      ) : null}
      {state.status === 'ready' ? <Ready view={state.view} {...props} /> : null}
    </View>
  );
}
