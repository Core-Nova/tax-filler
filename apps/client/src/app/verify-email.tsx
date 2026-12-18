import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { PrimaryButton, Screen, Text } from '../components/ui';
import { useAuth, useColors, useI18n } from '../providers';

/** Landing page of the link in the confirmation email. */
export default function VerifyEmail() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { api, signIn } = useAuth();
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const [status, setStatus] = useState<'working' | 'done' | 'failed'>('working');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // the link works once; never send it twice
    started.current = true;
    if (!token) {
      setStatus('failed');
      return;
    }
    api.verifyEmail(token).then(
      () => setStatus('done'),
      () => setStatus('failed'),
    );
  }, [api, token]);

  if (status === 'working') {
    return (
      <Screen>
        <Text variant="title" accessibilityRole="header" aria-live="polite">
          {t('verify.working')}
        </Text>
        <ActivityIndicator color={colors.brand} />
      </Screen>
    );
  }
  if (status === 'done') {
    return (
      <Screen
        footer={<PrimaryButton testID="sign-in" label={t('welcome.signIn')} onPress={signIn} />}
      >
        <Text variant="question" accessibilityRole="header" testID="verify-done">
          {t('verify.doneTitle')}
        </Text>
        <Text>{t('verify.doneBody')}</Text>
      </Screen>
    );
  }
  return (
    <Screen
      footer={
        <PrimaryButton label={t('welcome.signUp')} onPress={() => router.replace('/sign-up')} />
      }
    >
      <Text variant="question" accessibilityRole="header" testID="verify-failed">
        {t('verify.failedTitle')}
      </Text>
      <Text>{t('verify.failedBody')}</Text>
    </Screen>
  );
}
