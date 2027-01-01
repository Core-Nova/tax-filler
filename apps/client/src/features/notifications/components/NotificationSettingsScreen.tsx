import { useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { Announcement } from '../../../components/announcer';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import type { NotificationsApi } from '../api/notificationsApi';
import { useNotificationSettings, useNotificationsApi } from '../hooks/useNotificationSettings';
import { CHANNELS, type Audience, type Edits, gridRows } from '../model/grid';
import type { AccountNotificationPreferences } from '@taxfiller/api-types';
import { ControlsSection } from './ControlsSection';
import { PushSection } from './PushSection';
import { ScheduleSection } from './ScheduleSection';
import { digestFormOf, quietFormOf } from '../model/schedule';
import '../../../i18n/settingsCatalog';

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
    <View style={{ gap: space.md }} testID="notif-grid" accessibilityRole="list">
      {gridRows(prefs, audiences, edits).map((row) => (
        <View key={row.eventKey} role="listitem">
          <View
            style={{ gap: space.xs }}
            testID={`notif-${row.eventKey}`}
            accessibilityRole="group"
            accessibilityLabel={row.label}
          >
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
                    accessibilityLabel={`${row.label}, ${t(`notif.channel.${channel}`)}: ${t(cell.enabled ? 'notif.on' : 'notif.off')}`}
                    selected={cell.enabled}
                    disabled={row.locked}
                    onPress={() => onToggle(row.eventKey, channel, !cell.enabled)}
                  />
                );
              })}
            </View>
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
  onPhone,
}: {
  api: NotificationsApi;
  onBack: () => void;
  /** Opens "Phone and texts" (AF21); given while the flag `identity.phone_number` is on. */
  onPhone?: (() => void) | undefined;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const settings = useNotificationSettings(api);
  const { state } = settings;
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
          <ScheduleSection
            quiet={settings.quiet ?? quietFormOf(state.prefs)}
            digest={settings.digest ?? digestFormOf(state.prefs)}
            digestAvailable={state.prefs.digest?.available === true}
            showInvalid={settings.saved === 'invalid'}
            onQuiet={settings.changeQuiet}
            onDigest={settings.changeDigest}
          />
          <PrimaryButton
            testID="notif-save"
            label={t('notif.save')}
            loading={settings.saving}
            onPress={() => settings.dirty && void settings.save()}
          />
          {settings.saved === 'done' ? (
            <>
              <Text color={colors.success} testID="notif-saved">
                {t('notif.saved')}
              </Text>
              <Announcement message={t('notif.saved')} />
            </>
          ) : null}
          {settings.saved === 'invalid' ? (
            <Text color={colors.error} accessibilityRole="alert" testID="notif-save-invalid">
              {t('notif.invalidQuiet')}
            </Text>
          ) : null}
          {settings.saved === 'failed' ? (
            <Text color={colors.error} accessibilityRole="alert" testID="notif-save-error">
              {t('notif.saveFailed')}
            </Text>
          ) : null}
        </>
      ) : null}
      <ControlsSection api={api} />
      <PushSection api={api} />
      {onPhone ? (
        <LinkButton
          testID="notif-open-phone"
          label={t('phone.entry.open')}
          align="flex-start"
          onPress={onPhone}
        />
      ) : null}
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
  const back = useCallback(() => router.replace('/account'), [router]);
  const phoneOn = useFlag('identity.phone_number');
  const phone = useCallback(() => router.push('/account/phone'), [router]);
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
  return <NotificationSettingsView api={api} onBack={back} onPhone={phoneOn ? phone : undefined} />;
}
