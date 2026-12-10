import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ApiError } from '../api/client';
import { Field, PrimaryButton, Screen, Text } from '../components/ui';
import { useAuth, useI18n } from '../providers';

type Phase = 'form' | 'done' | 'linkFailed';

/** Landing page of the link in the reset email: a new password, typed twice. */
export default function ResetPassword() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { api, signIn } = useAuth();
  const { t, errorText } = useI18n();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [mismatch, setMismatch] = useState(false);
  const [phase, setPhase] = useState<Phase>(token ? 'form' : 'linkFailed');

  const submit = useCallback(async () => {
    if (busy || !token || !password) return;
    setError(undefined);
    setMismatch(password !== repeat);
    if (password !== repeat) return;
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      setPhase('done');
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === 'invalid_token') setPhase('linkFailed');
      else setError(errorText(code));
    } finally {
      setBusy(false);
    }
  }, [api, busy, errorText, password, repeat, token]);

  if (phase === 'done') {
    return (
      <Screen
        footer={<PrimaryButton testID="sign-in" label={t('welcome.signIn')} onPress={signIn} />}
      >
        <Text variant="question" accessibilityRole="header" testID="reset-done">
          {t('reset.doneTitle')}
        </Text>
        <Text>{t('reset.doneBody')}</Text>
      </Screen>
    );
  }

  if (phase === 'linkFailed') {
    return (
      <Screen
        footer={
          <PrimaryButton
            testID="new-link"
            label={t('reset.newLink')}
            onPress={() => router.replace('/forgot-password')}
          />
        }
      >
        <Text variant="question" accessibilityRole="header" testID="reset-failed">
          {t('reset.failedTitle')}
        </Text>
        <Text>{t('reset.failedBody')}</Text>
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      footer={
        <PrimaryButton
          testID="submit-reset"
          label={t('reset.submit')}
          onPress={() => void submit()}
          loading={busy}
          disabled={!password || !repeat}
        />
      }
    >
      <Text variant="question" accessibilityRole="header">
        {t('reset.title')}
      </Text>
      <Field
        testID="password"
        label={t('reset.password')}
        hint={t('reset.passwordHint')}
        {...(error ? { error } : {})}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
      />
      <Field
        testID="repeat"
        label={t('reset.repeat')}
        {...(mismatch ? { error: t('reset.mismatch') } : {})}
        value={repeat}
        onChangeText={setRepeat}
        secureTextEntry
        autoComplete="new-password"
        onSubmitEditing={() => void submit()}
      />
    </Screen>
  );
}
