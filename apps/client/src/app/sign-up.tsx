import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ApiError } from '../api/client';
import { Field, LinkButton, PrimaryButton, Screen, Text } from '../components/ui';
import { useAuth, useI18n } from '../providers';

export default function SignUp() {
  const { api, signIn } = useAuth();
  const { t, errorText } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);

  async function submit() {
    setBusy(true);
    setError(undefined);
    try {
      await api.register(email.trim(), password);
      setSent(true);
    } catch (e) {
      setError(errorText(e instanceof ApiError ? e.code : undefined));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Screen footer={<PrimaryButton label={t('welcome.signIn')} onPress={signIn} />}>
        <Text variant="question" accessibilityRole="header" testID="sent-title">
          {t('signUp.sentTitle')}
        </Text>
        <Text>{t('signUp.sentBody')}</Text>
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      footer={
        <>
          <PrimaryButton
            testID="submit-sign-up"
            label={t('signUp.submit')}
            onPress={() => void submit()}
            loading={busy}
            disabled={!email || !password}
          />
          <LinkButton label={t('signUp.haveAccount')} onPress={() => router.replace('/')} />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header">
        {t('signUp.title')}
      </Text>
      <Field
        testID="email"
        label={t('signUp.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      <Field
        testID="password"
        label={t('signUp.password')}
        hint={t('signUp.passwordHint')}
        {...(error ? { error } : {})}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        onSubmitEditing={() => void submit()}
      />
    </Screen>
  );
}
