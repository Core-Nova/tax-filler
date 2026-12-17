import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import type { NotificationsApi } from '../api/notificationsApi';
import { useNotificationSettings, useNotificationsApi } from '../hooks/useNotificationSettings';
import { CHANNELS, type Audience, type Edits, gridRows } from '../model/grid';
import type { AccountNotificationPreferences } from '@taxfiller/api-types';
import { PushSection } from './PushSection';

function Grid({
  prefs,
  audiences,
  edits,
  onToggle,
}: {
  prefs: AccountNotificationPreferences;
  audiences: Audience[];
  edits: Edits;
  onToggle: (eventKey: string, channel: string, enabled: boolean) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="notif-grid">
      {gridRows(prefs, audiences, edits).map((row) => (
        <View key={row.eventKey} style={{ gap: space.xs }} testID={`notif-${row.eventKey}`}>
          <Text variant="answer">{row.label}</Text>
          {row.locked ? (
            <Text variant="caption" color={colors.textSecondary}>
              {t('notif.locked')}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {CHANNELS.map((channel) => {
              const cell = row.cells[channel];
              if (!cell) return null;
              return (
                <ChipButton
                  key={channel}
                  testID={`notif-${row.eventKey}-${channel}`}
                  label={`${t(`notif.channel.${channel}`)}: ${t(cell.enabled ? 'notif.on' : 'notif.off')}`}
                  selected={cell.enabled}
                  disabled={row.locked}
                  onPress={() => onToggle(row.eventKey, channel, !cell.enabled)}
                />
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

/** The view of the settings: separate from the route so a test can give it an API. */
export function NotificationSettingsView({
  api,
  onBack,
}: {
  api: NotificationsApi;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const settings = useNotificationSettings(api);
  const { state } = settings;
  const dirty = Object.keys(settings.edits).length > 0;
  return (
    <Screen
      scroll
      footer={<LinkButton testID="notif-back" label={t('notif.back')} onPress={onBack} />}
    >
      <Text variant="question" accessibilityRole="header" testID="notif-title">
        {t('notif.title')}
      </Text>
      <Text>{t('notif.intro')}</Text>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {state.status === 'error' ? (
        <View style={{ gap: space.sm }}>
          <Text color={colors.error} accessibilityRole="alert" testID="notif-load-error">
            {t('notif.loadFailed')}
          </Text>
          <ChipButton testID="notif-retry" label={t('save.retry')} onPress={settings.reload} />
        </View>
      ) : null}
      {state.status === 'ready' ? (
        <>
          <Grid
            prefs={state.prefs}
            audiences={settings.audiences}
            edits={settings.edits}
            onToggle={settings.toggle}
          />
          <PrimaryButton
            testID="notif-save"
            label={t('notif.save')}
            loading={settings.saving}
            onPress={() => dirty && void settings.save()}
          />
          {settings.saved === 'done' ? (
            <Text color={colors.success} aria-live="polite" testID="notif-saved">
              {t('notif.saved')}
            </Text>
          ) : null}
          {settings.saved === 'failed' ? (
            <Text color={colors.error} accessibilityRole="alert" testID="notif-save-error">
              {t('notif.saveFailed')}
            </Text>
          ) : null}
        </>
      ) : null}
      <PushSection api={api} />
    </Screen>
  );
}

/** Signed in: the person's notification settings. Anyone else goes back to the start. */
export function NotificationSettingsScreen() {
  const { state } = useAuth();
  const router = useRouter();
  const colors = useColors();
  const { t } = useI18n();
  const api = useNotificationsApi();
  const back = useCallback(() => router.replace('/account' as Href), [router]);
  useEffect(() => {
    if (state.status === 'signedOut') router.replace('/');
  }, [state.status, router]);
  if (state.status !== 'signedIn') {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
        </View>
      </Screen>
    );
  }
  return <NotificationSettingsView api={api} onBack={back} />;
}
