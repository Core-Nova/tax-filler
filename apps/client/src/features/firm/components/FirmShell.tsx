import { Redirect, Tabs } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { PrimaryButton, Screen } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useAuth, useColors } from '../../../providers';
import { breakpoints } from '../../../theme/tokens';
import { tabBarOptions } from '../../../components/tabBarOptions';
import { FirmLiveProvider } from '../hooks/FirmLive';
import { FirmProvider, useFirm, useHttpFirmApi } from '../hooks/FirmProvider';
import { useCopy } from '../hooks/useCopy';
import { useFirmAccess } from '../hooks/useFirmAccess';
import { RunningTimerBar } from './RunningTimerBar';
import { SearchHost } from './SearchHost';
import { hiddenTabOptions } from './hiddenTab';

export const TABS = [
  { name: 'index', title: 'firm.tab.today' },
  { name: 'inbox', title: 'firm.tab.inbox' },
  { name: 'clients', title: 'firm.tab.clients' },
  { name: 'calendar', title: 'firm.tab.calendar' },
  { name: 'more', title: 'firm.tab.more' },
];

/**
 * Screens reached from the More tab (or by address) only. The router would send a focused route that is marked hidden
 * back to the first tab, so these stay declared and are kept out of the bar by `hiddenTabOptions`.
 */
export const HIDDEN_TABS = [
  ['pipelines', 'firm.pipeline.title'],
  ['reports', 'firm.reports.title'],
  ['team', 'firm.team.title'],
  ['engagements', 'firm.eng.title'],
  ['registers', 'firm.reg.title'],
  ['documents', 'firm.doc.title'],
  ['aml', 'firm.aml.title'],
  ['intake', 'firm.intake.title'],
  ['leads', 'firm.leads.title'],
  ['billing', 'firm.bill.title'],
  ['time', 'firm.time.title'],
  ['nra', 'firm.nra.title'],
  ['templates', 'firm.tpl.title'],
  ['template-library', 'firm.tplib.title'],
  ['recurring', 'firm.rec.title'],
  ['penalties', 'firm.pen.title'],
  ['notifications', 'firm.notif.title'],
  ['access-log', 'firm.log.title'],
  ['offboarding', 'firm.off.title'],
  ['hand-back', 'firm.handBack.title'],
  ['availability', 'firm.avail.title'],
] as const;

function FirmTabs() {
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
      <Tabs.Screen name="record/[type]/[id]" options={hiddenTabOptions()} />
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
          <View style={{ flex: 1 }}>
            <RunningTimerBar />
            <FirmTabs />
          </View>
        </SearchHost>
      </LiveHost>
    </FirmProvider>
  );
}
