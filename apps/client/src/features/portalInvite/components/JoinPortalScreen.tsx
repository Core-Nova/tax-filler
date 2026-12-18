import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, View } from 'react-native';
import {
  Field,
  LinkButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Text,
} from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../firm/hooks/useCopy';
import { BrandBar } from '../../portal/components/PortalHeader';
import { type JoinPortalState, useJoinPortal } from '../hooks/useJoinPortal';
import { usePublicBranding } from '../hooks/usePublicBranding';

/** AF27: the inviting firm's name, logo and colour above the sign-in prompt, when the link names the firm. */
function InvitingFirm({ firm }: { firm: string | null }) {
  const copyOf = useCopy();
  const branding = usePublicBranding(firm);
  if (!branding) return null;
  return (
    <>
      <BrandBar branding={branding} />
      {branding.displayName ? (
        <Text testID="join-portal-from">
          {copyOf('portalInvite.from', { firm: branding.displayName })}
        </Text>
      ) : null}
    </>
  );
}

function SignInPrompt({ firm }: { firm: string | null }) {
  const { t } = useI18n();
  const { signIn } = useAuth();
  const router = useRouter();
  return (
    <Screen
      footer={
        <>
          <PrimaryButton
            testID="join-portal-sign-in"
            label={t('portalInvite.signInButton')}
            onPress={signIn}
          />
          <SecondaryButton
            testID="join-portal-sign-up"
            label={t('portalInvite.signUpButton')}
            onPress={() => router.push('/sign-up' as Href)}
          />
        </>
      }
    >
      <InvitingFirm firm={firm} />
      <Text variant="question" accessibilityRole="header" testID="join-portal-title">
        {t('portalInvite.title')}
      </Text>
      <Text testID="join-portal-sign-in-text">{t('portalInvite.signIn')}</Text>
      <Text>{t('portalInvite.signInNote')}</Text>
    </Screen>
  );
}

type Done = Extract<JoinPortalState, { status: 'done' }>;

function DoneBody({ state }: { state: Done }) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const body = {
    open: 'portalInvite.doneBody',
    signInAgain: 'portalInvite.doneLater',
    notReady: state.stillNotReady ? 'portalInvite.notReadyStill' : 'portalInvite.notReady',
    otherActive: 'portalInvite.other',
  } as const;
  const title = {
    open: 'portalInvite.doneTitle',
    signInAgain: 'portalInvite.doneTitle',
    notReady: 'portalInvite.notReadyTitle',
    otherActive: 'portalInvite.otherTitle',
  } as const;
  return (
    <>
      <Text variant="question" accessibilityRole="header" testID="join-portal-done">
        {t(title[state.view])}
      </Text>
      <Text testID="join-portal-done-body">{t(body[state.view])}</Text>
      {state.errorCode ? (
        <Text color={colors.error} accessibilityRole="alert" testID="join-portal-error">
          {errorText(state.errorCode)}
        </Text>
      ) : null}
    </>
  );
}

function DoneFooter({
  state,
  onOpen,
  onActivate,
  onStay,
}: {
  state: Done;
  onOpen: () => void;
  onActivate: () => void;
  onStay: () => void;
}) {
  const { t } = useI18n();
  const { signIn } = useAuth();
  switch (state.view) {
    case 'open':
      return (
        <PrimaryButton testID="join-portal-open" label={t('portalInvite.open')} onPress={onOpen} />
      );
    case 'signInAgain':
      return (
        <PrimaryButton
          testID="join-portal-sign-in-again"
          label={t('portalInvite.signInAgain')}
          onPress={signIn}
        />
      );
    case 'notReady':
      return (
        <PrimaryButton
          testID="join-portal-check"
          label={t('portalInvite.check')}
          loading={state.busy}
          onPress={onActivate}
        />
      );
    case 'otherActive':
      return (
        <>
          <PrimaryButton
            testID="join-portal-switch"
            label={t('portalInvite.switch')}
            loading={state.busy}
            onPress={onActivate}
          />
          <LinkButton testID="join-portal-stay" label={t('portalInvite.stay')} onPress={onStay} />
        </>
      );
  }
}

function SignedInJoin({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const { t, errorText } = useI18n();
  const colors = useColors();
  const { code, setCode, state, submit, activate, open } = useJoinPortal(initialCode);
  const home = useCallback(() => router.replace('/' as Href), [router]);
  if (state.status === 'done') {
    return (
      <Screen
        footer={
          <DoneFooter
            state={state}
            onOpen={open}
            onActivate={() => void activate()}
            onStay={home}
          />
        }
      >
        <DoneBody state={state} />
      </Screen>
    );
  }
  return (
    <Screen
      scroll
      footer={
        <>
          <PrimaryButton
            testID="join-portal-submit"
            label={t('portalInvite.submit')}
            loading={state.busy}
            disabled={code.trim() === ''}
            onPress={() => void submit()}
          />
          <LinkButton testID="join-portal-home" label={t('portalInvite.home')} onPress={home} />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header" testID="join-portal-title">
        {t('portalInvite.title')}
      </Text>
      <Text>{t('portalInvite.intro')}</Text>
      {initialCode === '' ? (
        <Field
          testID="join-portal-code"
          label={t('portalInvite.code')}
          hint={t('portalInvite.codeHint')}
          value={code}
          onChangeText={setCode}
          autoCapitalize="none"
          autoCorrect={false}
        />
      ) : null}
      {state.busy ? (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
          testID="join-portal-progress"
        >
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
          <Text accessibilityRole="alert" style={{ flex: 1 }}>
            {t('portalInvite.progress')}
          </Text>
        </View>
      ) : null}
      {state.errorCode ? (
        <Text color={colors.error} accessibilityRole="alert" testID="join-portal-error">
          {errorText(state.errorCode)}
        </Text>
      ) : null}
    </Screen>
  );
}

/**
 * Landing page of the link in a portal invitation mail (`/join-portal?code=`, from `/portal/invitations/accept?code=`).
 * It sits outside the gated portal area: the person is no contact yet. The code is read once from the link and sent in
 * the body of the accept call, never put in another address; the call waits while the firm takes the acceptance over,
 * then the portal opens. Someone who is not signed in, or has no account yet, is asked to sign in or sign up first.
 */
export function JoinPortalScreen({ code, firm = null }: { code: string; firm?: string | null }) {
  const { state } = useAuth();
  const colors = useColors();
  const { t } = useI18n();
  if (state.status === 'signedOut' || state.status === 'error') return <SignInPrompt firm={firm} />;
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
