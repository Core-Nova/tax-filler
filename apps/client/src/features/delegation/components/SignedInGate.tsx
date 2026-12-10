import { useRouter } from 'expo-router';
import { type ReactNode, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Screen } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';

/** Shows [children] to a signed-in person; anyone else goes back to the start while a spinner shows. */
export function SignedInGate({ children }: { children: ReactNode }) {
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
  return <>{children}</>;
}
