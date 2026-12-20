import { ActivityIndicator, View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { Language } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import type { ConsentsState } from '../hooks/useConsents';
import {
  type ConsentPurpose,
  canGive,
  canWithdraw,
  purposeName,
  statusName,
  versionLabel,
} from '../model/consents';
import { formatWhen } from '../model/format';
import { HEALTH_PURPOSE } from '../model/healthConsent';

export interface ConsentsSectionProps {
  state: ConsentsState;
  /** The purpose whose decision is being saved. */
  busy: string | null;
  error: string | undefined;
  onDecide: (purpose: ConsentPurpose, decision: 'given' | 'withdrawn') => void;
  onRetry: () => void;
}

/** "Version 2026-12 on 17 December 2026, 10:00", or nothing before a first decision. */
function detailLine(
  p: ConsentPurpose,
  lang: Language,
  t: (key: 'consents.version' | 'consents.when' | 'consents.draftVersion') => string,
) {
  if (!p.version) return '';
  const version = fill(t('consents.version'), { version: versionLabel(p.version, t) });
  return p.decidedAt
    ? `${version} ${fill(t('consents.when'), { when: formatWhen(p.decidedAt, lang) })}`
    : version;
}

/**
 * The withdraw button. For health data (V13) it asks first and says what withdrawing does: the disability answers of
 * unfiled returns are deleted and such a return goes back to in progress.
 */
function WithdrawAction({
  purpose,
  name,
  busy,
  onDecide,
}: { purpose: ConsentPurpose; name: string } & Pick<ConsentsSectionProps, 'busy' | 'onDecide'>) {
  const { t } = useI18n();
  const label = fill(t('consents.withdrawLabel'), { name });
  if (purpose.purpose === HEALTH_PURPOSE) {
    return (
      <DangerAction
        testID="consent-health_data-withdraw"
        label={label}
        confirmLabel={t('consents.health.withdrawConfirm')}
        title={t('consents.health.withdrawTitle')}
        message={t('consents.health.withdrawWarning')}
        busy={busy === purpose.purpose}
        onConfirm={() => {
          if (!busy) onDecide(purpose, 'withdrawn');
        }}
      />
    );
  }
  return (
    <SecondaryButton
      testID={`consent-${purpose.purpose}-withdraw`}
      label={label}
      onPress={() => {
        if (!busy) onDecide(purpose, 'withdrawn');
      }}
    />
  );
}

function PurposeRow({
  purpose,
  busy,
  onDecide,
}: { purpose: ConsentPurpose } & Pick<ConsentsSectionProps, 'busy' | 'onDecide'>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const key = purposeName(purpose.purpose);
  const name = key ? t(key) : purpose.purpose;
  const detail = detailLine(purpose, lang, t);
  return (
    <View style={{ gap: space.xs }} testID={`consent-${purpose.purpose}`}>
      <Text variant="answer">{name}</Text>
      <Text
        variant="caption"
        color={colors.textSecondary}
        testID={`consent-${purpose.purpose}-status`}
      >
        {detail ? `${t(statusName(purpose.status))} · ${detail}` : t(statusName(purpose.status))}
      </Text>
      {purpose.requiresAcceptance ? (
        <Text variant="caption" testID={`consent-${purpose.purpose}-outdated`}>
          {fill(t('consents.outdated'), { version: versionLabel(purpose.currentVersion, t) })}
        </Text>
      ) : null}
      {purpose.required ? (
        <Text variant="caption" color={colors.textSecondary}>
          {t('consents.required')}
        </Text>
      ) : null}
      {purpose.purpose === HEALTH_PURPOSE ? (
        <Text testID="consent-health_data-description">{t('consents.health.description')}</Text>
      ) : null}
      {canWithdraw(purpose) ? (
        <WithdrawAction purpose={purpose} name={name} busy={busy} onDecide={onDecide} />
      ) : null}
      {canGive(purpose) ? (
        <SecondaryButton
          testID={`consent-${purpose.purpose}-give`}
          label={fill(t('consents.giveLabel'), { name })}
          onPress={() => {
            if (!busy) onDecide(purpose, 'given');
          }}
        />
      ) : null}
    </View>
  );
}

/** "Consents": each purpose with what was accepted and when; withdraw or give where the purpose allows it (D15). */
export function ConsentsSection({ state, busy, error, onDecide, onRetry }: ConsentsSectionProps) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const healthOn = useFlag('consent.health_data');
  if (state.status === 'hidden') return null;
  return (
    <View style={{ gap: space.md }} testID="consents-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('consents.title')}
      </Text>
      <Text>{t('consents.intro')}</Text>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {state.status === 'error' ? (
        <View style={{ gap: space.sm }}>
          <Text color={colors.error} accessibilityRole="alert" testID="consents-load-error">
            {t('consents.loadFailed')}
          </Text>
          <LinkButton testID="consents-retry" label={t('common.tryAgain')} onPress={onRetry} />
        </View>
      ) : null}
      {state.status === 'ready'
        ? state.consents.purposes
            .filter((p) => healthOn || p.purpose !== HEALTH_PURPOSE)
            .map((p) => <PurposeRow key={p.purpose} purpose={p} busy={busy} onDecide={onDecide} />)
        : null}
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="consents-error">
          {errorText(error)}
        </Text>
      ) : null}
    </View>
  );
}
