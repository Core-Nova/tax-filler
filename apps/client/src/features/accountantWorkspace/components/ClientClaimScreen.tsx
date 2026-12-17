import { useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { apiRequest } from '../../../api/typed';
import { Field, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useAuth, useI18n } from '../../../providers';
import { AckCheckbox } from '../../finish/components/AckCheckbox';

interface ClaimInput {
  code: string;
  email: string;
  password: string;
}

/**
 * A managed client claims their data (AC06, `/claim?code=...` from the mail): the address the link went to, a new
 * password and the terms make an own account with the data the accountant kept. Public: no session needed. Then sign in.
 */
export function ClientClaimScreen({ code }: { code: string | undefined }) {
  const { api, signIn } = useAuth();
  const { t, errorText } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const claim = useApiMutation({
    mutationFn: (input: ClaimInput) =>
      apiRequest(api, 'post', '/api/v1/auth/client-claims/accept', {
        body: { ...input, acceptTerms: true },
      }),
  });

  if (!code) {
    return (
      <Screen>
        <Text variant="question" accessibilityRole="header">
          {t('claim.title')}
        </Text>
        <Text accessibilityRole="alert" testID="claim-missing-code">
          {t('claim.missingCode')}
        </Text>
      </Screen>
    );
  }
  if (claim.isSuccess) {
    return (
      <Screen
        footer={<PrimaryButton testID="claim-sign-in" label={t('claim.signIn')} onPress={signIn} />}
      >
        <Text variant="question" accessibilityRole="header" testID="claim-done">
          {t('claim.done')}
        </Text>
      </Screen>
    );
  }
  const error = claim.isError ? errorText(errorCodeOf(claim.error)) : undefined;
  return (
    <Screen
      scroll
      footer={
        <PrimaryButton
          testID="claim-submit"
          label={t('claim.submit')}
          loading={claim.isPending}
          disabled={!email || !password || !accepted}
          onPress={() => claim.mutate({ code, email: email.trim(), password })}
        />
      }
    >
      <Text variant="question" accessibilityRole="header" testID="claim-title">
        {t('claim.title')}
      </Text>
      <Text>{t('claim.intro')}</Text>
      <Field
        testID="claim-email"
        label={t('claim.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      <Field
        testID="claim-password"
        label={t('claim.password')}
        hint={t('signUp.passwordHint')}
        {...(error ? { error } : {})}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
      />
      <AckCheckbox
        testID="claim-accept-terms"
        label={t('claim.terms')}
        checked={accepted}
        onToggle={() => setAccepted((v) => !v)}
      />
    </Screen>
  );
}
