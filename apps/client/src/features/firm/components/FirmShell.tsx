import { Redirect, Tabs } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { PrimaryButton, Screen } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useAuth, useColors } from '../../../providers';
import { breakpoints } from '../../../theme/tokens';
import { FirmLiveProvider } from '../hooks/FirmLive';
import { FirmProvider, useFirm, useHttpFirmApi } from '../hooks/FirmProvider';
import { useCopy } from '../hooks/useCopy';
import { useFirmAccess } from '../hooks/useFirmAccess';
import { SearchHost } from './SearchHost';

const TABS = [
  { name: 'index', title: 'firm.tab.today' },
  { name: 'inbox', title: 'firm.tab.inbox' },
  { name: 'clients', title: 'firm.tab.clients' },
  { name: 'calendar', title: 'firm.tab.calendar' },
  { name: 'more', title: 'firm.tab.more' },
];

/** Screens of the records pack, reached from the More tab only. */
const RECORD_TABS = [
  ['documents', 'firm.doc.title'],
  ['aml', 'firm.aml.title'],
  ['intake', 'firm.intake.title'],
  ['billing', 'firm.bill.title'],
  ['time', 'firm.time.title'],
  ['nra', 'firm.nra.title'],
  ['templates', 'firm.tpl.title'],
  ['penalties', 'firm.pen.title'],
  ['notifications', 'firm.notif.title'],
  ['access-log', 'firm.log.title'],
] as const;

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
      <Tabs.Screen
        name="pipelines"
        options={{ href: null, title: copyOf('firm.pipeline.title') }}
      />
      <Tabs.Screen name="reports" options={{ href: null, title: copyOf('firm.reports.title') }} />
      <Tabs.Screen name="team" options={{ href: null, title: copyOf('firm.team.title') }} />
      <Tabs.Screen name="engagements" options={{ href: null, title: copyOf('firm.eng.title') }} />
      <Tabs.Screen name="registers" options={{ href: null, title: copyOf('firm.reg.title') }} />
      {RECORD_TABS.map(([name, title]) => (
        <Tabs.Screen key={name} name={name} options={{ href: null, title: copyOf(title) }} />
      ))}
      <Tabs.Screen name="record/[type]/[id]" options={{ href: null }} />
    </Tabs>
  );
}

/** Opens the event stream for the firm screens while the member is signed in; the phone polls instead. */
function LiveHost({ children }: { children: ReactNode }) {
  const { api } = useFirm();
  const auth = useAuth();
  const { liveEvents } = usePlatform();
  return (
    <FirmLiveProvider
      source={liveEvents}
      url={api.eventsUrl()}
      active={auth.state.status === 'signedIn'}
    >
      {children}
    </FirmLiveProvider>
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
      <LiveHost>
        <SearchHost>
          <FirmTabs />
        </SearchHost>
      </LiveHost>
    </FirmProvider>
  );
}
