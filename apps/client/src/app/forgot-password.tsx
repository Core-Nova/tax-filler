import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ApiError } from '../api/client';
import { Field, LinkButton, PrimaryButton, Screen, Text } from '../components/ui';
import { useAuth, useI18n } from '../providers';

/**
 * Asks for a password-reset link. The answer is the same for every address, so the message
 * after sending says "if an account exists" and never confirms one.
 */
export default function ForgotPassword() {
  const { api } = useAuth();
  const { t, errorText } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);

  const submit = useCallback(async () => {
    if (!email.trim() || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.requestPasswordReset(email.trim());
      setSent(true);
    } catch (e) {
      setError(errorText(e instanceof ApiError ? e.code : undefined));
    } finally {
      setBusy(false);
    }
  }, [api, busy, email, errorText]);

  if (sent) {
    return (
      <Screen
        footer={
          <LinkButton
            testID="back-to-sign-in"
            label={t('forgot.back')}
            onPress={() => router.replace('/')}
          />
        }
      >
        <Text variant="question" accessibilityRole="header" testID="forgot-sent-title">
          {t('forgot.sentTitle')}
        </Text>
        <Text testID="forgot-sent-body">{t('forgot.sentBody')}</Text>
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      footer={
        <>
          <PrimaryButton
            testID="submit-forgot"
            label={t('forgot.submit')}
            onPress={() => void submit()}
            loading={busy}
            disabled={!email.trim()}
          />
          <LinkButton label={t('forgot.back')} onPress={() => router.replace('/')} />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header">
        {t('forgot.title')}
      </Text>
      <Text>{t('forgot.intro')}</Text>
      <Field
        testID="email"
        label={t('forgot.email')}
        {...(error ? { error } : {})}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
        onSubmitEditing={() => void submit()}
      />
    </Screen>
  );
}
