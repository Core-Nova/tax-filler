import type { NotificationPreferences } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { usePlatform } from '../../../platform';
import { useFlag } from '../../flags/useFlag';
import { type EnableResult, enablePush } from '../../push/pushRegistration';
import { ScrollView, View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Card, Field, PrimaryButton, Tap, Text } from '../../../components/ui';
import { useOpenNotice } from '../hooks/useOpenNotice';
import { type NotificationInboxItem, noticeTarget } from '../model/updates';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { type CallNotice, useCalls } from '../hooks/useRecordCalls';
import {
  CHANNELS,
  type Edits,
  type QuietForm,
  editKey,
  gridRows,
  momentText,
  quietBody,
  quietFormOf,
  quietProblem,
  settingsChange,
} from '../model/settings';
import { ControlsSection } from '../../notifications/components/ControlsSection';
import { CallNoticeLine, Caption, ChoiceRow, Section } from './FileParts';
import { FirmDefaults } from './FirmDefaults';
import { ChipButton, FirmFrame } from './FirmParts';
import '../../../i18n/settingsCatalog';

const keyOf = (p: { status: number; code?: string | undefined }): CallNotice => ({
  key:
    p.code === 'locked_setting' || p.status === 400
      ? 'firm.notif.refused'
      : p.status === 403
        ? 'firm.guard.forbidden'
        : 'firm.guard.failed',
  reload: false,
});

function Grid({
  prefs,
  edits,
  onToggle,
}: {
  prefs: NotificationPreferences;
  edits: Edits;
  onToggle: (eventKey: string, channel: string, enabled: boolean) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="notif-grid">
      {gridRows(prefs, edits).map((row) => (
        <View key={row.eventKey} style={{ gap: space.xs }} testID={`notif-${row.eventKey}`}>
          <Text variant="answer">{row.label}</Text>
          {row.locked ? (
            <Text
              variant="caption"
              color={colors.textSecondary}
              testID={`notif-locked-${row.eventKey}`}
            >
              {copyOf('firm.notif.locked')}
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
                  label={`${copyOf(`firm.notif.channel.${channel}`)}: ${copyOf(cell.enabled ? 'firm.notif.on' : 'firm.notif.off')}`}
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

function Preferences() {
  const copyOf = useCopy();
  const { api } = useFirm();
  const { lang } = useI18n();
  const prefs = useLoad(() => api.preferences(), lang);
  const [edits, setEdits] = useState<Edits>({});
  const [quiet, setQuiet] = useState<QuietForm | null>(null);
  const [locale, setLocale] = useState('');
  const [shown, setShown] = useState(false);
  const calls = useCalls(() => {
    setEdits({});
    setQuiet(null);
    setLocale('');
    setShown(false);
    prefs.reload();
  }, keyOf);
  const data = prefs.state.status === 'ready' ? prefs.state.data : null;
  const form = quiet ?? (data ? quietFormOf(data) : null);
  const problem = shown && form ? quietProblem(form) : null;
  const save = useCallback(() => {
    if (!data || !form) return;
    setShown(true);
    if (quietProblem(form)) return;
    const settings = settingsChange(data, edits);
    void calls.run(() =>
      api.updatePreferences({
        ...(settings && settings.length > 0 ? { settings } : {}),
        ...(quiet ? { quietHours: quietBody(quiet) } : {}),
        ...(locale && locale !== data.locale ? { locale: locale as 'bg' | 'en' } : {}),
      }),
    );
  }, [api, calls, data, edits, form, locale, quiet]);
  return (
    <Section
      id="notif-prefs"
      title={copyOf('firm.notif.prefs')}
      note={copyOf('firm.notif.prefsNote')}
      failed={prefs.state.status === 'error'}
      onRetry={prefs.reload}
    >
      {data && form ? (
        <>
          <Grid
            prefs={data}
            edits={edits}
            onToggle={(eventKey, channel, enabled) =>
              setEdits((e) => ({ ...e, [editKey(eventKey, channel)]: enabled }))
            }
          />
          <Caption text={copyOf('firm.notif.quiet')} />
          <ChipButton
            testID="quiet-toggle"
            label={copyOf(form.enabled ? 'firm.notif.quietOn' : 'firm.notif.quietOff')}
            selected={form.enabled}
            onPress={() => setQuiet({ ...form, enabled: !form.enabled })}
          />
          {form.enabled ? (
            <View style={{ gap: space.sm }}>
              <Field
                testID="quiet-start"
                label={copyOf('firm.notif.quietStart')}
                value={form.start}
                onChangeText={(start) => setQuiet({ ...form, start })}
              />
              <Field
                testID="quiet-end"
                label={copyOf('firm.notif.quietEnd')}
                value={form.end}
                onChangeText={(end) => setQuiet({ ...form, end })}
                {...(problem === 'time' ? { error: copyOf('firm.notif.quietInvalid') } : {})}
              />
            </View>
          ) : null}
          <Caption text={copyOf('firm.notif.language')} />
          <ChoiceRow
            id="notif-locale"
            choices={[
              { value: 'bg', label: 'BG' },
              { value: 'en', label: 'EN' },
            ]}
            value={locale || data.locale}
            onChange={setLocale}
          />
          <PrimaryButton
            testID="notif-save"
            label={copyOf('firm.notif.save')}
            loading={calls.busy}
            onPress={save}
          />
          <CallNoticeLine notice={calls.notice} testID="notif-notice" />
        </>
      ) : null}
    </Section>
  );
}

const PUSH_RESULT_KEY = {
  enabled: 'firm.notif.pushDone',
  denied: 'firm.notif.pushDenied',
  failed: 'firm.notif.pushFailed',
  unavailable: 'firm.notif.pushFailed',
} as const;

/** The tap that turns push on: the system permission prompt appears here and nowhere earlier. */
function PushToggle({ onRegistered }: { onRegistered: () => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const { push, secureStorage } = usePlatform();
  const pushFlag = useFlag('notifications.push');
  const [result, setResult] = useState<EnableResult | null>(null);
  const [busy, setBusy] = useState(false);
  const turnOn = useCallback(async () => {
    setBusy(true);
    const outcome = await enablePush(push, secureStorage, api);
    setResult(outcome);
    setBusy(false);
    if (outcome === 'enabled') onRegistered();
  }, [api, onRegistered, push, secureStorage]);
  if (!push.available || !pushFlag) return null;
  return (
    <View style={{ gap: space.xs }}>
      <ChipButton
        testID="push-enable"
        label={copyOf('firm.notif.pushEnable')}
        disabled={busy}
        onPress={() => void turnOn()}
      />
      {result ? (
        <Text variant="caption" color={colors.textSecondary} testID="push-result">
          {copyOf(PUSH_RESULT_KEY[result])}
        </Text>
      ) : null}
    </View>
  );
}

function Devices() {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const devices = useLoad(() => api.devices(), 'devices');
  const calls = useCalls(devices.reload, keyOf);
  const list = devices.state.status === 'ready' ? devices.state.data.devices : [];
  return (
    <Section
      id="notif-devices"
      title={copyOf('firm.notif.devices')}
      note={copyOf('firm.notif.devicesNote')}
      failed={devices.state.status === 'error'}
      onRetry={devices.reload}
    >
      <PushToggle onRegistered={devices.reload} />
      {devices.state.status === 'ready' && list.length === 0 ? (
        <Text color={colors.textSecondary} testID="devices-empty">
          {copyOf('firm.notif.noDevices')}
        </Text>
      ) : null}
      {list.map((d) => (
        <View key={d.id} testID={`device-${d.id}`} style={{ gap: space.xs }}>
          <Text variant="answer">{copyOf(`firm.notif.platform.${d.platform}`)}</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.notif.lastSeen', { at: momentText(d.lastSeenAt) })}
          </Text>
          <DangerAction
            compact
            testID={`device-remove-${d.id}`}
            label={copyOf('firm.notif.removeDevice')}
            disabled={calls.busy}
            onConfirm={() => void calls.run(() => api.removeDevice(d.id))}
          />
        </View>
      ))}
      <CallNoticeLine notice={calls.notice} testID="devices-notice" />
    </Section>
  );
}

/** A notice's title; opens the record the notice is about (AF45) when it names one. */
function NoticeTitle({ n }: Readonly<{ n: NotificationInboxItem }>) {
  const copyOf = useCopy();
  const open = useOpenNotice();
  const title = <Text variant="answer">{n.title}</Text>;
  if (!noticeTarget(n)) return title;
  return (
    <Tap
      testID={`notice-open-${n.id}`}
      accessibilityRole="link"
      accessibilityLabel={copyOf('firm.updates.openRecord', { title: n.title })}
      onPress={() => {
        open(n);
      }}
    >
      {title}
    </Tap>
  );
}

function Inbox() {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const { lang } = useI18n();
  const inbox = useLoad(() => api.inbox(), lang);
  const calls = useCalls(inbox.reload, keyOf);
  const items = inbox.state.status === 'ready' ? inbox.state.data.items : [];
  return (
    <Section
      id="notif-inbox"
      title={copyOf('firm.notif.inbox')}
      failed={inbox.state.status === 'error'}
      onRetry={inbox.reload}
    >
      {inbox.state.status === 'ready' && items.length === 0 ? (
        <Text color={colors.textSecondary} testID="inbox-empty">
          {copyOf('firm.notif.inboxEmpty')}
        </Text>
      ) : null}
      {items.map((n) => (
        <View key={n.id} testID={`notice-${n.id}`} style={{ gap: space.xs }}>
          <NoticeTitle n={n} />
          <Text>{n.body}</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {momentText(n.createdAt)}
          </Text>
          {n.readAt ? null : (
            <ChipButton
              testID={`notice-read-${n.id}`}
              label={copyOf('firm.notif.markRead')}
              disabled={calls.busy}
              onPress={() => void calls.run(() => api.markNoticeRead(n.id))}
            />
          )}
        </View>
      ))}
      <CallNoticeLine notice={calls.notice} testID="inbox-notice" />
    </Section>
  );
}

function ControlsPanel() {
  const { api } = useFirm();
  return (
    <Card>
      <ControlsSection api={api} />
    </Card>
  );
}

/** Notification settings of the signed-in person: event x channel grid, quiet hours, devices and the in-app inbox (AF19, AF20). */
export function NotificationsScreen() {
  const copyOf = useCopy();
  return (
    <FirmFrame title={copyOf('firm.notif.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Preferences />
        <FirmDefaults />
        <ControlsPanel />
        <Devices />
        <Inbox />
      </ScrollView>
    </FirmFrame>
  );
}
