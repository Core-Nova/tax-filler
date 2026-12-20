import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ApiError } from '../api/client';
import { Field, LinkButton, PrimaryButton, Screen, Text } from '../components/ui';
import { signUpProblem } from '../features/auth/model/signUpForm';
import { AckCheckbox } from '../features/finish/components/AckCheckbox';
import { LegalReadLinks } from '../features/legal/components/LegalReadLinks';
import { useAuth, useColors, useI18n } from '../providers';

/** A message to correct something, and the part of the form it belongs to. */
interface Shown {
  field: 'email' | 'password' | 'form';
  text: string;
}

interface SubmitArgs {
  api: ReturnType<typeof useAuth>['api'];
  email: string;
  password: string;
  accepted: boolean;
  errorText: ReturnType<typeof useI18n>['errorText'];
  setBusy: (busy: boolean) => void;
  setShown: (shown: Shown | undefined) => void;
  setSent: (sent: boolean) => void;
}

async function submitSignUp(args: SubmitArgs) {
  const { api, email, password, accepted, errorText, setBusy, setShown, setSent } = args;
  const problem = signUpProblem(email, password, accepted);
  if (problem) {
    setShown({ field: problem.field, text: errorText(problem.code) });
    return;
  }
  setBusy(true);
  setShown(undefined);
  try {
    await api.register(email.trim(), password, accepted);
    setSent(true);
  } catch (e) {
    setShown({ field: 'form', text: errorText(e instanceof ApiError ? e.code : undefined) });
  } finally {
    setBusy(false);
  }
}

export default function SignUp() {
  const { api, signIn } = useAuth();
  const { t, errorText } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // D15: the terms and the privacy notice are accepted with the account; identity records the versions in force
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  // V15: a message stays until the person changes something, so it never describes input that was already corrected
  const [shown, setShown] = useState<Shown>();
  const [sent, setSent] = useState(false);

  const submitArgs = { api, email, password, accepted, errorText, setBusy, setShown, setSent };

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
        {...(shown?.field === 'email' ? { error: shown.text } : {})}
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setShown(undefined);
        }}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      <Field
        testID="password"
        label={t('signUp.password')}
        hint={t('signUp.passwordHint')}
        {...(shown?.field === 'password' ? { error: shown.text } : {})}
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setShown(undefined);
        }}
        secureTextEntry
        autoComplete="new-password"
        onSubmitEditing={() => void submitSignUp(submitArgs)}
      />
      <LegalReadLinks />
      <AckCheckbox
        testID="accept-terms"
        label={t('signUp.acceptTerms')}
        checked={accepted}
        onToggle={() => {
          setAccepted(!accepted);
          setShown(undefined);
        }}
      />
      {shown?.field === 'form' ? (
        <Text color={colors.error} accessibilityRole="alert" testID="sign-up-error">
          {shown.text}
        </Text>
      ) : null}
    </Screen>
  );
}
