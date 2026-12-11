import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { PrimaryButton, Screen } from '../../../components/ui';
import { useColors } from '../../../providers';
import { breakpoints } from '../../../theme/tokens';
import { FirmProvider, useHttpFirmApi } from '../hooks/FirmProvider';
import { useCopy } from '../hooks/useCopy';
import { useFirmAccess } from '../hooks/useFirmAccess';

const TABS = [
  { name: 'index', title: 'firm.tab.today' },
  { name: 'inbox', title: 'firm.tab.inbox' },
  { name: 'clients', title: 'firm.tab.clients' },
  { name: 'calendar', title: 'firm.tab.calendar' },
  { name: 'more', title: 'firm.tab.more' },
];

function FirmTabs() {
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
      <Tabs.Screen name="record/[type]/[id]" options={{ href: null }} />
    </Tabs>
  );
}

/** The firm layout: reached only when `GET /api/firm/v1/me` succeeds; anyone else goes to the taxpayer app. */
export function FirmShell() {
  const colors = useColors();
  const copyOf = useCopy();
  const api = useHttpFirmApi();
  const access = useFirmAccess(api);
  if (access.status === 'none') return <Redirect href="/" />;
  if (access.status === 'error') {
    return (
      <Screen
        footer={
          <PrimaryButton
            testID="firm-retry"
            label={copyOf('firm.partialRetry')}
            onPress={access.retry}
          />
        }
      >
        <View />
      </Screen>
    );
  }
  if (access.status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
      </View>
    );
  }
  return (
    <FirmProvider me={access.me} api={api}>
      <FirmTabs />
    </FirmProvider>
  );
}
