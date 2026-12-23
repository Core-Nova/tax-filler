import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import { useFlag } from '../../flags/useFlag';
import {
  type EnableResult,
  disablePush,
  enablePush,
  registeredDeviceId,
} from '../../push/pushRegistration';
import type { NotificationsApi } from '../api/notificationsApi';
import { useNotificationsApi } from '../hooks/useNotificationSettings';

const RESULT_KEY = {
  enabled: 'notif.push.done',
  denied: 'notif.push.denied',
  failed: 'notif.push.failed',
  unavailable: 'notif.push.failed',
} as const;

/**
 * Push on this phone. The system permission prompt appears only from the tap on "Turn on push" here, never at start.
 * On the web there is no push, so nothing is drawn; while the flag `notifications.push` is off the app does not offer it.
 */
export function PushSection({ api }: { api: NotificationsApi }) {
  const { t } = useI18n();
  const colors = useColors();
  const { push, secureStorage } = usePlatform();
  const flagOn = useFlag('notifications.push');
  const [registered, setRegistered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EnableResult | 'off' | null>(null);

  useEffect(() => {
    let alive = true;
    void registeredDeviceId(secureStorage).then((id) => alive && setRegistered(id !== null));
    return () => {
      alive = false;
    };
  }, [secureStorage]);

  const turnOn = useCallback(async () => {
    setBusy(true);
    const outcome = await enablePush(push, secureStorage, api);
    setBusy(false);
    setResult(outcome);
    if (outcome === 'enabled') setRegistered(true);
  }, [api, push, secureStorage]);

  const turnOff = useCallback(async () => {
    setBusy(true);
    await disablePush(secureStorage, api);
    setBusy(false);
    setRegistered(false);
    setResult('off');
  }, [api, secureStorage]);

  if (!push.available || !flagOn) return null;
  return (
    <View style={{ gap: space.sm }} testID="push-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('notif.push.title')}
      </Text>
      <Text>{t(registered ? 'notif.push.on' : 'notif.push.intro')}</Text>
      <ChipButton
        testID={registered ? 'push-disable' : 'push-enable'}
        label={t(registered ? 'notif.push.disable' : 'notif.push.enable')}
        disabled={busy}
        onPress={() => void (registered ? turnOff() : turnOn())}
      />
      {result && result !== 'off' ? (
        <Text variant="caption" color={colors.textSecondary} testID="push-result">
          {t(RESULT_KEY[result])}
        </Text>
      ) : null}
    </View>
  );
}

/** The push switch with the person's own notifications api, for screens outside this feature (the portal's More page, AF15). */
export function PushSwitch() {
  return <PushSection api={useNotificationsApi()} />;
}
