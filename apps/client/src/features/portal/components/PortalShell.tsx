import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { PrimaryButton, Screen } from '../../../components/ui';
import { useColors } from '../../../providers';
import { breakpoints } from '../../../theme/tokens';
import { useCopy } from '../../firm/hooks/useCopy';
import { useLoad } from '../../firm/hooks/useLoad';
import { PortalProvider, useHttpPortalApi } from '../hooks/PortalProvider';
import { usePortalAccess } from '../hooks/usePortalAccess';
import type { PortalApi } from '../api/portalApi';

const TABS = [
  { name: 'index', title: 'portal.tab.home' },
  { name: 'documents', title: 'portal.tab.documents' },
  { name: 'messages', title: 'portal.tab.messages' },
  { name: 'invoices', title: 'portal.tab.invoices' },
  { name: 'account', title: 'portal.tab.account' },
];

function PortalTabs() {
  const colors = useColors();
  const copyOf = useCopy();
  const { width } = useWindowDimensions();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // a bar at the bottom on a phone, at the side on a desktop browser
        tabBarPosition: width >= breakpoints.desktop ? 'left' : 'bottom',
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderColor: colors.border },
        tabBarLabelStyle: { fontSize: 13 },
        tabBarIcon: () => null,
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: copyOf(tab.title) }} />
      ))}
    </Tabs>
  );
}

/** The entities of the contact (switcher); when they cannot be read the tabs still work with one client group. */
function WithEntities({ api }: { api: PortalApi }) {
  const { state } = useLoad(() => api.entities());
  if (state.status === 'loading') return <Spinner />;
  return (
    <PortalProvider api={api} entities={state.status === 'ready' ? state.data : []}>
      <PortalTabs />
    </PortalProvider>
  );
}

function Spinner() {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
    </View>
  );
}

/** The portal layout: reached only when `GET /api/portal/v1/home` answers; anyone else goes to the other apps. */
export function PortalShell() {
  const copyOf = useCopy();
  const api = useHttpPortalApi();
  const access = usePortalAccess(api);
  if (access.status === 'none') return <Redirect href="/" />;
  if (access.status === 'error') {
    return (
      <Screen
        footer={
          <PrimaryButton
            testID="portal-retry"
            label={copyOf('firm.partialRetry')}
            onPress={access.retry}
          />
        }
      >
        <View />
      </Screen>
    );
  }
  if (access.status === 'loading') return <Spinner />;
  return <WithEntities api={api} />;
}
