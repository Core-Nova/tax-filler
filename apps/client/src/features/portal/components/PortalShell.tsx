import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { PrimaryButton, Screen } from '../../../components/ui';
import { useColors } from '../../../providers';
import { breakpoints } from '../../../theme/tokens';
import { tabBarOptions } from '../../../components/tabBarOptions';
import { hiddenTabOptions } from '../../firm/components/hiddenTab';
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
  { name: 'proposals', title: 'portal.tab.proposals' },
  { name: 'account', title: 'portal.tab.account' },
];

/** Screens reached from a card or a link only (AF17: the booking page from Home); declared, but not in the bar. */
const HIDDEN_TABS = [['booking', 'portal.booking.title']] as const;

function PortalTabs() {
  const colors = useColors();
  const copyOf = useCopy();
  const { width } = useWindowDimensions();
  return (
    <Tabs screenOptions={tabBarOptions(colors, width >= breakpoints.desktop)}>
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: copyOf(tab.title) }} />
      ))}
      {HIDDEN_TABS.map(([name, title]) => (
        <Tabs.Screen key={name} name={name} options={hiddenTabOptions(copyOf(title))} />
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
