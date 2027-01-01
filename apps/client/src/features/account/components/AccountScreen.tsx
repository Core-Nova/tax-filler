import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useFlag } from '../../flags/useFlag';
import { confirmationOf } from '../../plans';
import { useClearQuery } from '../../links/navigation';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useAccountDeletion } from '../hooks/useAccountDeletion';
import { isAccountantTier } from '../../accountantWorkspace';
import { useAccountTier } from '../hooks/useAccountTier';
import { useConsents } from '../hooks/useConsents';
import { useDataExport } from '../hooks/useDataExport';
import { useEmailPreferences } from '../hooks/useEmailPreferences';
import { useEmailChange } from '../hooks/useEmailChange';
import { usePasswordChange } from '../hooks/usePasswordChange';
import { useSessions } from '../hooks/useSessions';
import { useSignInMethods } from '../hooks/useSignInMethods';
import {
  type DeletionReturn,
  deletionReturnOf,
  type GoogleNotice,
  noticeOf,
} from '../model/signIn';
import { emailChangeTokenOf } from '../model/accountChanges';
import { AccountView, type AccountViewProps } from './AccountView';
import '../../../i18n/planCatalog';

/** The link of an e-mail change opened while signed out (G17a): it needs the signed-in account, so say so and stay. */
function SignInFirst() {
  const router = useRouter();
  const { t } = useI18n();
  return (
    <Screen
      footer={
        <LinkButton
          testID="account-home"
          label={t('account.home')}
          onPress={() => router.replace('/')}
        />
      }
    >
      <Text accessibilityRole="alert" testID="email-confirm-sign-in-first">
        {t('account.email.signInFirst')}
      </Text>
    </Screen>
  );
}

/** The link of a plan's confirmation opened while signed out (V42): sign in and come back to it. */
function SignInForConfirmation({ confirmation }: Readonly<{ confirmation: string }>) {
  const router = useRouter();
  const { signIn } = useAuth();
  const { t } = useI18n();
  return (
    <Screen
      footer={
        <LinkButton
          testID="account-home"
          label={t('account.home')}
          onPress={() => {
            router.replace('/');
          }}
        />
      }
    >
      <Text accessibilityRole="alert" testID="confirmation-sign-in-first">
        {t('plans.confirmation.signInFirst')}
      </Text>
      <PrimaryButton
        testID="confirmation-sign-in"
        label={t('plans.confirmation.signIn')}
        onPress={() => {
          signIn({ confirmation });
        }}
      />
    </Screen>
  );
}

/** Signed in: the account screen. Anyone else goes back to the start (or is told to sign in for an e-mail link). */
export function AccountScreen() {
  const { state } = useAuth();
  const router = useRouter();
  const colors = useColors();
  const { t } = useI18n();
  const { emailChange } = useLocalSearchParams<{ emailChange?: string | string[] }>();
  const emailLink = emailChangeTokenOf(emailChange) !== undefined;
  const { confirmation } = useLocalSearchParams<{ confirmation?: string | string[] }>();
  const contract = confirmationOf(confirmation);
  const stays = emailLink || contract !== undefined;
  useEffect(() => {
    if (state.status === 'signedOut' && !stays) router.replace('/');
  }, [state.status, router, stays]);
  if (state.status === 'signedOut' && emailLink) return <SignInFirst />;
  if (state.status === 'signedOut' && contract) {
    return <SignInForConfirmation confirmation={contract} />;
  }
  if (state.status !== 'signedIn') {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
        </View>
      </Screen>
    );
  }
  return <SignedInAccount />;
}

/** Identity's way back after confirming with Google before a deletion (`?deletion=`): handed on once, the query cleared. */
function useDeletionReturn(onReturn: (value: DeletionReturn) => void) {
  const { deletion } = useLocalSearchParams<{ deletion?: string | string[] }>();
  const onDeletion = useCallback(
    (raw: string | string[]) => {
      const value = deletionReturnOf(raw);
      if (value) onReturn(value);
    },
    [onReturn],
  );
  useClearQuery('deletion', deletion, onDeletion);
}

/** The token of `?emailChange=` (the link sent to the new address, G17a): confirmed once, the query cleared. */
function useEmailChangeReturn(onToken: (token: string) => void) {
  const { emailChange } = useLocalSearchParams<{ emailChange?: string | string[] }>();
  // the query is cleared asynchronously: a render before that must not confirm the same link again
  const handled = useRef<string | undefined>(undefined);
  const onEmailChange = useCallback(
    (raw: string | string[]) => {
      const token = emailChangeTokenOf(raw);
      if (token && token !== handled.current) {
        handled.current = token;
        onToken(token);
      }
    },
    [onToken],
  );
  useClearQuery('emailChange', emailChange, onEmailChange);
}

/** The one-time notice from `?google=` (identity's return): kept in state, the query is cleared. */
function useGoogleNotice() {
  const { google } = useLocalSearchParams<{ google?: string | string[] }>();
  const [notice, setNotice] = useState<GoogleNotice | undefined>(() => noticeOf(google));
  const onGoogle = useCallback((raw: string | string[]) => {
    setNotice(noticeOf(raw));
  }, []);
  useClearQuery('google', google, onGoogle);
  return {
    notice,
    dismiss: useCallback(() => setNotice(undefined), []),
    /** The result of a link a phone ran in the system browser (no return address to read it from). */
    show: setNotice,
  };
}

/** "Change password" and "Change e-mail" (G17a) as the view wants them; also confirms an e-mail link the screen was opened with. */
function useAccountChanges(
  onSetPassword: () => void,
): Pick<AccountViewProps, 'password' | 'email'> {
  const password = usePasswordChange();
  const email = useEmailChange();
  const { confirmLink } = email;
  useEmailChangeReturn(useCallback((token: string) => void confirmLink(token), [confirmLink]));
  return {
    password: {
      state: password.state,
      onOpen: password.open,
      onValue: password.setValue,
      onSubmit: () => void password.submit(),
      onClose: password.close,
      onSetPassword,
      reauth: {
        state: password.reauth.state,
        onPassword: password.reauth.setPassword,
        onConfirm: () => void password.reauth.confirm(),
        onCancel: password.close,
      },
    },
    email: {
      state: email.state,
      onOpen: email.open,
      onValue: email.setValue,
      onSubmit: () => void email.submit(),
      onClose: email.close,
      reauth: {
        state: email.reauth.state,
        onPassword: email.reauth.setPassword,
        onConfirm: () => void email.reauth.confirm(),
        onCancel: email.close,
      },
      confirmation: email.confirmation,
      onDismissConfirmation: email.dismissConfirmation,
    },
  };
}

function SignedInAccount() {
  const { signOut, state } = useAuth();
  const me = state.status === 'signedIn' ? state.me : null;
  const router = useRouter();
  const goHome = useCallback(() => router.replace('/'), [router]);
  const afterSignOutEverywhere = useCallback(() => {
    // the sessions call (sign out everywhere) has already ended the sessions at identity; signOut here only clears this
    // device (offline answers, signed-in state), a failure of it is ignored, and the person goes home either way
    void signOut()
      .catch(() => undefined)
      .then(goHome);
  }, [signOut, goHome]);
  const afterDeletion = useCallback(() => router.replace('/account-deleted'), [router]);
  const sessions = useSessions(afterSignOutEverywhere);
  const { notice, dismiss, show } = useGoogleNotice();
  // the Google steps are a round trip through identity: the web window navigates, a phone opens the system browser
  const signIn = useSignInMethods(true, show);
  const data = useDataExport();
  const consents = useConsents();
  const emailPrefs = useEmailPreferences();
  const deletion = useAccountDeletion(afterDeletion);
  const changes = useAccountChanges(useCallback(() => router.push('/forgot-password'), [router]));
  const network = useFlag('accountant.network');
  const notices = useFlag('notifications.account_events');
  const phoneOn = useFlag('identity.phone_number');
  const tier = useAccountTier();
  useDeletionReturn(deletion.returned);
  // an account without a password confirms the deletion with Google; known once the sign-in methods are loaded
  const withGoogle = signIn.state.status === 'ready' && !signIn.state.view.hasPassword;
  return (
    <AccountView
      onSignOut={afterSignOutEverywhere}
      sessions={{
        state: sessions.state,
        busy: sessions.busy,
        error: sessions.error,
        othersEnded: sessions.othersEnded,
        onSignOut: (id) => void sessions.signOutOne(id),
        onSignOutOthers: () => void sessions.signOutOthers(),
        onSignOutAll: () => void sessions.signOutAll(),
        onRetry: sessions.reload,
      }}
      signIn={{
        state: signIn.state,
        step: signIn.step,
        linking: signIn.linking,
        error: signIn.error,
        onLink: () => void signIn.link(),
        onAskUnlink: signIn.ask,
        onCancelUnlink: signIn.cancel,
        onUnlink: () => void signIn.unlink(),
        onRetry: signIn.reload,
        onSetPassword: () => router.push('/forgot-password'),
        reauth: {
          state: signIn.reauth.state,
          onPassword: signIn.reauth.setPassword,
          onConfirm: () => void signIn.reauth.confirm(),
          onCancel: signIn.cancel,
        },
      }}
      password={changes.password}
      email={changes.email}
      notice={{ value: notice, onDismiss: dismiss }}
      data={{ state: data.state, onStart: () => void data.start() }}
      consents={{
        state: consents.state,
        busy: consents.busy,
        error: consents.error,
        onDecide: (purpose, decision) => void consents.decide(purpose, decision),
        onRetry: consents.reload,
      }}
      emailPrefs={{
        state: emailPrefs.state,
        busy: emailPrefs.busy,
        error: emailPrefs.error,
        onToggle: (category, enabled) => void emailPrefs.toggle(category, enabled),
        onRetry: emailPrefs.reload,
      }}
      deletion={{
        step: deletion.step,
        password: deletion.password,
        error: deletion.error,
        withGoogle,
        googleConfirmed: deletion.googleConfirmed,
        redirecting: deletion.redirecting,
        notice: deletion.notice,
        onPassword: deletion.setPassword,
        onOpen: deletion.open,
        onCancel: deletion.cancel,
        onConfirm: () => void deletion.confirm(),
        onConfirmWithGoogle: () => void deletion.confirmWithGoogle(),
      }}
      onHome={goHome}
      onDataAccess={() => router.push('/data-access')}
      onPhone={phoneOn ? () => router.push('/account/phone') : undefined}
      onNotifications={notices ? () => router.push('/account/notifications') : undefined}
      onWorkspace={
        isAccountantTier(me?.tier) ? () => router.push('/accountant/workspaces') : undefined
      }
      tier={{
        state: tier.state,
        confirming: tier.confirming,
        busy: tier.busy,
        done: tier.done,
        error: tier.error,
        onUpgrade: network ? () => router.push('/account/accountant') : undefined,
        onAskDowngrade: tier.ask,
        onCancelDowngrade: tier.cancel,
        onDowngrade: () => void tier.downgrade(),
        onRetry: tier.reload,
      }}
    />
  );
}
