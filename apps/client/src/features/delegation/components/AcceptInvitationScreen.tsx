import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useAcceptInvitation } from '../hooks/useAcceptInvitation';
import type { Grant } from '../model/delegation';
import { formatLastDay } from '../model/format';

function SignInPrompt() {
  const { t } = useI18n();
  const { signIn } = useAuth();
  return (
    <Screen
      footer={
        <PrimaryButton
          testID="accept-sign-in"
          label={t('accountant.accept.signInButton')}
          onPress={signIn}
        />
      }
    >
      <Text variant="question" accessibilityRole="header" testID="accept-title">
        {t('accountant.accept.title')}
      </Text>
      <Text testID="accept-sign-in-text">{t('accountant.accept.signIn')}</Text>
      <Text>{t('accountant.accept.signInNote')}</Text>
    </Screen>
  );
}

function Done({
  grant,
  onClients,
  onHome,
}: {
  grant: Grant;
  onClients: () => void;
  onHome: () => void;
}) {
  const { t, lang } = useI18n();
  return (
    <Screen
      footer={
        <>
          <PrimaryButton
            testID="accept-to-clients"
            label={t('accountant.accept.toClients')}
            onPress={onClients}
          />
          <LinkButton testID="accept-home" label={t('accountant.accept.home')} onPress={onHome} />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header" testID="accept-done">
        {t('accountant.accept.doneTitle')}
      </Text>
      <Text testID="accept-done-body">
        {fill(t('accountant.accept.doneBody'), { when: formatLastDay(grant.expiresAt, lang) })}
      </Text>
    </Screen>
  );
}

function SignedInAccept({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const { t, errorText } = useI18n();
  const colors = useColors();
  const { code, setCode, state, submit } = useAcceptInvitation(initialCode);
  const clients = useCallback(() => router.replace('/accountant/clients' as Href), [router]);
  const home = useCallback(() => router.replace('/' as Href), [router]);
  if (state.status === 'done')
    return <Done grant={state.grant} onClients={clients} onHome={home} />;
  return (
    <Screen
      scroll
      footer={
        <>
          <PrimaryButton
            testID="accept-submit"
            label={t('accountant.accept.submit')}
            loading={state.busy}
            disabled={code.trim() === ''}
            onPress={() => void submit()}
          />
          <LinkButton testID="accept-home" label={t('accountant.accept.home')} onPress={home} />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header" testID="accept-title">
        {t('accountant.accept.title')}
      </Text>
      <Text>{t('accountant.accept.intro')}</Text>
      <Field
        testID="accept-code"
        label={t('accountant.accept.code')}
        hint={t('accountant.accept.codeHint')}
        value={code}
        onChangeText={setCode}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {state.errorCode ? (
        <Text color={colors.error} accessibilityRole="alert" testID="accept-error">
          {errorText(state.errorCode)}
        </Text>
      ) : null}
    </Screen>
  );
}

/**
 * Landing page of the link in the invitation mail (`/accountant/invitations/accept?code=`), N09 accountant side.
 * The code is read once into the field and sent in the body of the accept call, never put in another address.
 */
export function AcceptInvitationScreen({ code }: { code: string }) {
  const { state } = useAuth();
  const colors = useColors();
  const { t } = useI18n();
  if (state.status === 'signedOut' || state.status === 'error') return <SignInPrompt />;
  if (state.status === 'loading') {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
        </View>
      </Screen>
    );
  }
  return <SignedInAccept initialCode={code} />;
}
