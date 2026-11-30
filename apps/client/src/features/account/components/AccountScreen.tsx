import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Screen } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useAccountDeletion } from '../hooks/useAccountDeletion';
import { useDataExport } from '../hooks/useDataExport';
import { useSessions } from '../hooks/useSessions';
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

function SignedInAccount() {
  const { signOut } = useAuth();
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
  const data = useDataExport();
  const deletion = useAccountDeletion(afterDeletion);
  return (
    <AccountView
      sessions={{
        state: sessions.state,
        busy: sessions.busy,
        error: sessions.error,
        onSignOut: (id) => void sessions.signOutOne(id),
        onSignOutAll: () => void sessions.signOutAll(),
        onRetry: sessions.reload,
      }}
      data={{ state: data.state, onStart: () => void data.start() }}
      deletion={{
        step: deletion.step,
        password: deletion.password,
        error: deletion.error,
        onPassword: deletion.setPassword,
        onOpen: deletion.open,
        onCancel: deletion.cancel,
        onConfirm: () => void deletion.confirm(),
      }}
      onHome={goHome}
      onDataAccess={() => router.push('/data-access' as Href)}
    />
  );
}
