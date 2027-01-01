import { useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, Screen, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { usePhone } from '../hooks/usePhone';
import { useTextSettings } from '../hooks/useTextSettings';
import { PhoneView } from './PhoneView';
import '../../../i18n/settingsCatalog';

function SignedInPhone() {
  const router = useRouter();
  const phone = usePhone();
  const texts = useTextSettings();
  const back = useCallback(() => router.replace('/account'), [router]);
  return (
    <PhoneView
      phone={{
        load: phone.load,
        form: phone.form,
        wait: phone.wait,
        reauth: {
          state: phone.reauth.state,
          onPassword: phone.reauth.setPassword,
          onConfirm: () => void phone.reauth.confirm(),
          onCancel: phone.close,
        },
        onOpen: phone.open,
        onClose: phone.close,
        onValue: phone.setValue,
        onCode: phone.setCode,
        onSend: () => void phone.submit(),
        onResend: () => void phone.ask(),
        onConfirm: () => void phone.check(),
        onRemove: () => void phone.drop(),
        onRetry: phone.reload,
      }}
      texts={{
        load: texts.load,
        busy: texts.busy,
        error: texts.error,
        onViber: (on) => void texts.setViber(on),
        onStopped: (stopped) => void texts.setStopped(stopped),
        onRetry: texts.reload,
      }}
      onBack={back}
    />
  );
}

/** Signed in and the flag `identity.phone_number` on: "Phone and texts". Anyone else goes back to the start or the account. */
export function PhoneScreen() {
  const { state } = useAuth();
  const router = useRouter();
  const colors = useColors();
  const { t } = useI18n();
  const enabled = useFlag('identity.phone_number');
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
  if (!enabled) {
    return (
      <Screen
        footer={
          <LinkButton
            testID="phone-back"
            label={t('phone.back')}
            onPress={() => router.replace('/account')}
          />
        }
      >
        <Text testID="phone-unavailable">{t('phone.unavailable')}</Text>
      </Screen>
    );
  }
  return <SignedInPhone />;
}
