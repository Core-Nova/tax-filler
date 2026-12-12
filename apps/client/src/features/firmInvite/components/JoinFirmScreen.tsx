import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useJoinFirm } from '../hooks/useJoinFirm';

function SignInPrompt() {
  const { t } = useI18n();
  const { signIn } = useAuth();
  return (
    <Screen
      footer={
        <PrimaryButton
          testID="join-sign-in"
          label={t('firmInvite.signInButton')}
          onPress={signIn}
        />
      }
    >
      <Text variant="question" accessibilityRole="header" testID="join-title">
        {t('firmInvite.title')}
      </Text>
      <Text testID="join-sign-in-text">{t('firmInvite.signIn')}</Text>
      <Text>{t('firmInvite.signInNote')}</Text>
    </Screen>
  );
}

function Done({ tokenRefreshed, onOpen }: { tokenRefreshed: boolean; onOpen: () => void }) {
  const { t } = useI18n();
  const { signIn } = useAuth();
  return (
    <Screen
      footer={
        tokenRefreshed ? (
          <PrimaryButton testID="join-open" label={t('firmInvite.open')} onPress={onOpen} />
        ) : (
          <PrimaryButton
            testID="join-sign-in-again"
            label={t('firmInvite.signInAgain')}
            onPress={signIn}
          />
        )
      }
    >
      <Text variant="question" accessibilityRole="header" testID="join-done">
        {t('firmInvite.doneTitle')}
      </Text>
      <Text testID="join-done-body">
        {t(tokenRefreshed ? 'firmInvite.doneBody' : 'firmInvite.doneLater')}
      </Text>
    </Screen>
  );
}

function SignedInJoin({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const { t, errorText } = useI18n();
  const colors = useColors();
  const { code, setCode, state, submit } = useJoinFirm(initialCode);
  const open = useCallback(() => router.replace('/firm' as Href), [router]);
  const home = useCallback(() => router.replace('/' as Href), [router]);
  if (state.status === 'done') return <Done tokenRefreshed={state.tokenRefreshed} onOpen={open} />;
  return (
    <Screen
      scroll
      footer={
        <>
          <PrimaryButton
            testID="join-submit"
            label={t('firmInvite.submit')}
            loading={state.busy}
            disabled={code.trim() === ''}
            onPress={() => void submit()}
          />
          <LinkButton testID="join-home" label={t('firmInvite.home')} onPress={home} />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header" testID="join-title">
        {t('firmInvite.title')}
      </Text>
      <Text>{t('firmInvite.intro')}</Text>
      <Field
        testID="join-code"
        label={t('firmInvite.code')}
        hint={t('firmInvite.codeHint')}
        value={code}
        onChangeText={setCode}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {state.errorCode ? (
        <Text color={colors.error} accessibilityRole="alert" testID="join-error">
          {errorText(state.errorCode)}
        </Text>
      ) : null}
    </Screen>
  );
}

/**
 * Landing page of the link in a firm invitation mail (`/join-firm?code=`, from `/firm/invitations/accept?code=`).
 * The code is read once into the field and sent in the body of the accept call, never put in another address;
 * afterwards the session carries the firm and the workspace opens.
 */
export function JoinFirmScreen({ code }: { code: string }) {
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
  return <SignedInJoin initialCode={code} />;
}
