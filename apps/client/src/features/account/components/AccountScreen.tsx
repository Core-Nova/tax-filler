import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { Screen } from '../../../components/ui';
import { useFlag } from '../../flags/useFlag';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useAccountDeletion } from '../hooks/useAccountDeletion';
import { isAccountantTier } from '../../accountantWorkspace/model/accountantWorkspace';
import { useAccountTier } from '../hooks/useAccountTier';
import { useConsents } from '../hooks/useConsents';
import { useDataExport } from '../hooks/useDataExport';
import { useSessions } from '../hooks/useSessions';
import { useSignInMethods } from '../hooks/useSignInMethods';
import {
  type DeletionReturn,
  deletionReturnOf,
  type GoogleNotice,
  noticeOf,
} from '../model/signIn';
import { AccountView } from './AccountView';

/** Signed in: the account screen. Anyone else goes back to the start. */
export function AccountScreen() {
  const { state } = useAuth();
  const router = useRouter();
  const colors = useColors();
  const { t } = useI18n();
  useEffect(() => {
    if (state.status === 'signedOut') router.replace('/');
  }, [state.status, router]);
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
  const router = useRouter();
  const { deletion } = useLocalSearchParams<{ deletion?: string | string[] }>();
  useEffect(() => {
    if (deletion === undefined) return;
    const value = deletionReturnOf(deletion);
    if (value) onReturn(value);
    router.setParams({ deletion: undefined });
  }, [deletion, onReturn, router]);
}

/** The one-time notice from `?google=` (identity's return): kept in state, the query is cleared. */
function useGoogleNotice() {
  const router = useRouter();
  const { google } = useLocalSearchParams<{ google?: string | string[] }>();
  const [notice, setNotice] = useState<GoogleNotice | undefined>(() => noticeOf(google));
  useEffect(() => {
    if (google === undefined) return;
    setNotice(noticeOf(google));
    router.setParams({ google: undefined });
  }, [google, router]);
  return { notice, dismiss: useCallback(() => setNotice(undefined), []) };
}

function SignedInAccount() {
  const { signOut, state } = useAuth();
  const me = state.status === 'signedIn' ? state.me : null;
  const router = useRouter();
  const goHome = useCallback(() => router.replace('/'), [router]);
  const afterSignOutEverywhere = useCallback(() => {
    // identity ended every session; this clears the offline answers and the signed-in state
    void signOut()
      .catch(() => undefined)
      .then(goHome);
  }, [signOut, goHome]);
  const afterDeletion = useCallback(() => router.replace('/account-deleted'), [router]);
  const sessions = useSessions(afterSignOutEverywhere);
  const signIn = useSignInMethods(Platform.OS === 'web'); // the link flow is a browser round trip
  const { notice, dismiss } = useGoogleNotice();
  const data = useDataExport();
  const consents = useConsents();
  const deletion = useAccountDeletion(afterDeletion);
  const network = useFlag('accountant.network');
  const notices = useFlag('notifications.account_events');
  const tier = useAccountTier();
  useDeletionReturn(deletion.returned);
  // an account without a password confirms the deletion with Google; known once the sign-in methods are loaded
  const withGoogle = signIn.state.status === 'ready' && !signIn.state.view.hasPassword;
  return (
    <AccountView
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
      notice={{ value: notice, onDismiss: dismiss }}
      data={{ state: data.state, onStart: () => void data.start() }}
      consents={{
        state: consents.state,
        busy: consents.busy,
        error: consents.error,
        onDecide: (purpose, decision) => void consents.decide(purpose, decision),
        onRetry: consents.reload,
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
      onDataAccess={() => router.push('/data-access' as Href)}
      onNotifications={notices ? () => router.push('/account/notifications' as Href) : undefined}
      onWorkspace={
        isAccountantTier(me?.tier) ? () => router.push('/accountant/workspaces' as Href) : undefined
      }
      tier={{
        state: tier.state,
        confirming: tier.confirming,
        busy: tier.busy,
        done: tier.done,
        error: tier.error,
        onUpgrade: network ? () => router.push('/account/accountant' as Href) : undefined,
        onAskDowngrade: tier.ask,
        onCancelDowngrade: tier.cancel,
        onDowngrade: () => void tier.downgrade(),
        onRetry: tier.reload,
      }}
    />
  );
}
