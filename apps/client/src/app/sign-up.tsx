import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ApiError } from '../api/client';
import { Field, LinkButton, PrimaryButton, Screen, Text } from '../components/ui';
import { AckCheckbox } from '../features/finish/components/AckCheckbox';
import { useAuth, useI18n } from '../providers';

interface SubmitArgs {
  api: ReturnType<typeof useAuth>['api'];
  email: string;
  password: string;
  accepted: boolean;
  errorText: ReturnType<typeof useI18n>['errorText'];
  setBusy: (busy: boolean) => void;
  setError: (error: string | undefined) => void;
  setSent: (sent: boolean) => void;
}

async function submitSignUp(args: SubmitArgs) {
  const { api, email, password, accepted, errorText, setBusy, setError, setSent } = args;
  setBusy(true);
  setError(undefined);
  try {
    await api.register(email.trim(), password, accepted);
    setSent(true);
  } catch (e) {
    setError(errorText(e instanceof ApiError ? e.code : undefined));
  } finally {
    setBusy(false);
  }
}

export default function SignUp() {
  const { api, signIn } = useAuth();
  const { t, errorText } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // D15: the terms and the privacy notice are accepted with the account; identity records the versions in force
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);

  const submitArgs = { api, email, password, accepted, errorText, setBusy, setError, setSent };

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
            onPress={() => void submitSignUp(submitArgs)}
            loading={busy}
            disabled={!email || !password || !accepted}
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
        onSubmitEditing={() => {
          if (accepted) void submitSignUp(submitArgs);
        }}
      />
      <AckCheckbox
        testID="accept-terms"
        label={t('signUp.acceptTerms')}
        checked={accepted}
        onToggle={() => setAccepted((v) => !v)}
      />
    </Screen>
  );
}
