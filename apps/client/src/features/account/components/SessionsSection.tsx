import { ActivityIndicator, View } from 'react-native';
import { Card, LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { SessionsState } from '../hooks/useSessions';
import { formatWhen } from '../model/format';
import type { SessionRow } from '../model/types';

function SessionItem({
  row,
  busy,
  onSignOut,
}: {
  row: SessionRow;
  busy: boolean;
  onSignOut: () => void;
}) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const device = row.device ?? t('account.session.unknown');
  return (
    <Card>
      <View testID={`session-${row.id}`} style={{ gap: space.xs }}>
        <Text variant="answer">{device}</Text>
        {row.current ? (
          <Text variant="label" color={colors.success} testID={`session-current-${row.id}`}>
            {`✓ ${t('account.session.current')}`}
          </Text>
        ) : null}
        <Text variant="caption" color={colors.textSecondary}>
          {fill(t('account.session.lastUsed'), { when: formatWhen(row.lastSeenAt, lang) })}
        </Text>
        {row.current ? null : (
          <LinkButton
            testID={`session-signout-${row.id}`}
            label={t('account.session.signOut')}
            accessibilityLabel={fill(t('account.session.signOutLabel'), { device })}
            align="flex-start"
            onPress={busy ? () => undefined : onSignOut}
          />
        )}
      </View>
    </Card>
  );
}

/** "Sign out of all other devices" (G17): only while another device is signed in; says how many ended. */
function OtherDevices({
  state,
  busy,
  othersEnded,
  onSignOutOthers,
}: {
  state: SessionsState;
  busy: boolean;
  othersEnded: number | undefined;
  onSignOutOthers: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const others = state.status === 'ready' && state.rows.some((row) => !row.current);
  return (
    <>
      {othersEnded !== undefined ? (
        <Text color={colors.success} accessibilityRole="alert" testID="sessions-others-ended">
          {fill(t('account.sessions.othersEnded'), { count: String(othersEnded) })}
        </Text>
      ) : null}
      {others ? (
        <SecondaryButton
          testID="sign-out-others"
          label={
            busy ? t('account.sessions.signingOutOthers') : t('account.sessions.signOutOthers')
          }
          onPress={busy ? () => undefined : onSignOutOthers}
        />
      ) : null}
    </>
  );
}

/** "Where you are signed in": the devices, a sign-out for each other one, one for all others and one for all. */
export function SessionsSection({
  state,
  busy,
  error,
  othersEnded,
  onSignOut,
  onSignOutOthers,
  onSignOutAll,
  onRetry,
}: {
  state: SessionsState;
  busy: string | null;
  error: string | undefined;
  othersEnded?: number | undefined;
  onSignOut: (id: string) => void;
  onSignOutOthers: () => void;
  onSignOutAll: () => void;
  onRetry: () => void;
}) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="sessions-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.sessions.title')}
      </Text>
      <Text>{t('account.sessions.intro')}</Text>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {state.status === 'error' ? (
        <>
          <Text color={colors.error} accessibilityRole="alert" testID="sessions-error">
            {t('account.sessions.loadFailed')}
          </Text>
          <LinkButton testID="sessions-retry" label={t('common.tryAgain')} onPress={onRetry} />
        </>
      ) : null}
      {state.status === 'ready' && state.rows.length === 0 ? (
        <Text color={colors.textSecondary}>{t('account.sessions.none')}</Text>
      ) : null}
      {state.status === 'ready'
        ? state.rows.map((row) => (
            <SessionItem
              key={row.id}
              row={row}
              busy={busy !== null}
              onSignOut={() => onSignOut(row.id)}
            />
          ))
        : null}
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="sessions-action-error">
          {errorText(error)}
        </Text>
      ) : null}
      <OtherDevices
        state={state}
        busy={busy !== null}
        othersEnded={othersEnded}
        onSignOutOthers={onSignOutOthers}
      />
      <SecondaryButton
        testID="sign-out-everywhere"
        label={t('account.signOutEverywhere')}
        onPress={busy !== null ? () => undefined : onSignOutAll}
      />
      <Text variant="caption" color={colors.textSecondary}>
        {t('account.signOutEverywhereNote')}
      </Text>
    </View>
  );
}
