import { ActivityIndicator, View } from 'react-native';
import { DangerButton } from '../../../components/buttons';
import { Card, LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { DelegationManager } from '../hooks/useDelegationManager';
import {
  type Grant,
  type Invitation,
  activeGrants,
  clientRef,
  openInvitations,
  scopeKey,
} from '../model/delegation';
import { formatLastDay, formatMoment, joinYears } from '../model/format';
import { InviteFormView } from './InviteFormView';

function ScopeLines({ scopes }: { scopes: readonly string[] }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <>
      {scopes.map((scope) => {
        const key = scopeKey(scope);
        return (
          <Text key={scope} variant="caption" color={colors.textSecondary}>
            {key ? t(key) : scope}
          </Text>
        );
      })}
    </>
  );
}

function InvitationCard({
  invitation,
  manager,
}: {
  invitation: Invitation;
  manager: DelegationManager;
}) {
  const { t, lang } = useI18n();
  const colors = useColors();
  return (
    <Card>
      <View testID={`invitation-${invitation.id}`} style={{ gap: space.xs }}>
        <Text variant="label" color={colors.textSecondary}>
          {fill(t('delegation.invitations.expires'), {
            when: formatMoment(invitation.expiresAt, lang),
          })}
        </Text>
        <Text>
          {fill(t('delegation.grants.until'), {
            when: formatLastDay(invitation.grantExpiresAt, lang),
          })}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {fill(t('delegation.grants.years'), { years: joinYears(invitation.taxYears) })}
        </Text>
        <ScopeLines scopes={invitation.scopes} />
        <LinkButton
          testID={`invitation-cancel-${invitation.id}`}
          label={t('delegation.invitations.cancel')}
          onPress={() => void manager.cancelInvitation(invitation.id)}
          align="flex-start"
        />
      </View>
    </Card>
  );
}

function RevokeControls({ grant, manager }: { grant: Grant; manager: DelegationManager }) {
  const { t } = useI18n();
  const colors = useColors();
  const ref = clientRef(grant.accountantUserId);
  if (manager.confirming !== grant.id) {
    return (
      <DangerButton
        testID={`grant-revoke-${grant.id}`}
        label={t('delegation.grants.revoke')}
        onPress={() => manager.askRevoke(grant.id)}
      />
    );
  }
  return (
    <View
      style={{ gap: space.sm }}
      role="alertdialog"
      accessibilityLabel={fill(t('delegation.grants.revokeLabel'), { ref })}
    >
      <Text color={colors.error} accessibilityRole="alert" testID={`grant-confirm-${grant.id}`}>
        {t('delegation.grants.confirm')}
      </Text>
      <DangerButton
        testID={`grant-revoke-yes-${grant.id}`}
        label={t('delegation.grants.confirmYes')}
        loading={manager.busy}
        onPress={() => void manager.revoke(grant.id)}
      />
      <LinkButton
        testID={`grant-revoke-no-${grant.id}`}
        label={t('delegation.grants.confirmNo')}
        onPress={() => manager.askRevoke(null)}
      />
    </View>
  );
}

function GrantCard({ grant, manager }: { grant: Grant; manager: DelegationManager }) {
  const { t, lang } = useI18n();
  const colors = useColors();
  return (
    <Card>
      <View testID={`grant-${grant.id}`} style={{ gap: space.xs }}>
        <Text variant="answer">
          {fill(t('delegation.grants.accountant'), { ref: clientRef(grant.accountantUserId) })}
        </Text>
        <Text>
          {fill(t('delegation.grants.until'), { when: formatLastDay(grant.expiresAt, lang) })}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {fill(t('delegation.grants.years'), { years: joinYears(grant.taxYears) })}
        </Text>
        <ScopeLines scopes={grant.scopes} />
        <RevokeControls grant={grant} manager={manager} />
      </View>
    </Card>
  );
}

function Lists({ manager }: { manager: DelegationManager }) {
  const { t } = useI18n();
  const colors = useColors();
  if (manager.state.status !== 'ready') return null;
  const invitations = openInvitations(manager.state.data.invitations);
  const grants = activeGrants(manager.state.data.given);
  return (
    <>
      <Text variant="title" accessibilityRole="header">
        {t('delegation.invitations.title')}
      </Text>
      {invitations.length === 0 ? (
        <Text color={colors.textSecondary} testID="invitations-empty">
          {t('delegation.invitations.none')}
        </Text>
      ) : (
        invitations.map((i) => <InvitationCard key={i.id} invitation={i} manager={manager} />)
      )}
      <Text variant="title" accessibilityRole="header">
        {t('delegation.grants.title')}
      </Text>
      {grants.length === 0 ? (
        <Text color={colors.textSecondary} testID="grants-empty">
          {t('delegation.grants.none')}
        </Text>
      ) : (
        grants.map((g) => <GrantCard key={g.id} grant={g} manager={manager} />)
      )}
    </>
  );
}

function Status({ manager }: { manager: DelegationManager }) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  return (
    <>
      {manager.state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {manager.state.status === 'error' ? (
        <>
          <Text color={colors.error} accessibilityRole="alert" testID="delegations-error">
            {t('delegation.loadFailed')}
          </Text>
          <LinkButton
            testID="delegations-retry"
            label={t('common.tryAgain')}
            onPress={manager.reload}
          />
        </>
      ) : null}
      {manager.notice ? (
        <Text color={colors.success} accessibilityRole="alert" testID="delegations-notice">
          {t(manager.notice)}
        </Text>
      ) : null}
      {manager.errorCode && !manager.form ? (
        <Text color={colors.error} accessibilityRole="alert" testID="delegations-failure">
          {errorText(manager.errorCode)}
        </Text>
      ) : null}
    </>
  );
}

/** "Accountant access" (N09, the taxpayer's side): invitations and grants, an invite form, revoke. */
export function DelegationsView({
  manager,
  onBack,
}: {
  manager: DelegationManager;
  onBack: () => void;
}) {
  const { t, errorText } = useI18n();
  return (
    <Screen
      scroll
      footer={
        <LinkButton testID="delegations-back" label={t('delegation.back')} onPress={onBack} />
      }
    >
      <View style={{ gap: space.md, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="delegations-title">
          {t('delegation.title')}
        </Text>
        <Text>{t('delegation.intro')}</Text>
        <Status manager={manager} />
        {manager.form ? (
          <InviteFormView
            form={manager.form}
            taxYear={manager.taxYear}
            countries={manager.countries}
            errors={manager.errors}
            busy={manager.busy}
            error={manager.errorCode ? errorText(manager.errorCode) : undefined}
            onChange={manager.change}
            onSubmit={() => void manager.submit()}
            onCancel={manager.closeForm}
          />
        ) : (
          <PrimaryButton
            testID="invite-open"
            label={t('delegation.invite.open')}
            onPress={manager.openForm}
          />
        )}
        <Lists manager={manager} />
      </View>
    </Screen>
  );
}
