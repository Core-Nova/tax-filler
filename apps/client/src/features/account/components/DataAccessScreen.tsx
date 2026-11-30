import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Screen } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useDataAccess } from '../hooks/useDataAccess';
import { DataAccessView } from './DataAccessView';

function SignedInDataAccess() {
  const router = useRouter();
  const { state, reload, loadMore } = useDataAccess();
  const back = useCallback(() => router.replace('/account' as Href), [router]);
  return (
    <DataAccessView state={state} onRetry={reload} onMore={() => void loadMore()} onBack={back} />
  );
}

/** Signed in: "Who saw my data". Anyone else goes back to the start. */
export function DataAccessScreen() {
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
  return <SignedInDataAccess />;
}
