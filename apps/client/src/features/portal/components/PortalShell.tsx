import { Redirect, Tabs } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { MainLandmark, SkipToMain } from '../../../components/SkipToMain';
import { PrimaryButton, Screen } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useAuth, useColors } from '../../../providers';
import { breakpoints } from '../../../theme/tokens';
import { tabBarOptions } from '../../../components/tabBarOptions';
import { hiddenTabOptions } from '../../firm/components/hiddenTab';
import { FirmLiveProvider } from '../../firm';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { PortalProvider, useHttpPortalApi } from '../hooks/PortalProvider';
import { useBranding } from '../hooks/useBranding';
import { usePortalAccess } from '../hooks/usePortalAccess';
import { usePortalUnread } from '../hooks/usePortalUnread';
import type { PortalApi } from '../api/portalApi';
import { PortalHeader } from './PortalHeader';
import '../../../i18n/firmPortalCatalog';
import '../../../i18n/portalCatalog';

export const TABS = [
  { name: 'index', title: 'portal.tab.home' },
  { name: 'documents', title: 'portal.tab.documents' },
  { name: 'messages', title: 'portal.tab.messages' },
  { name: 'invoices', title: 'portal.tab.invoices' },
  { name: 'proposals', title: 'portal.tab.proposals' },
  { name: 'account', title: 'portal.tab.account' },
  { name: 'more', title: 'portal.tab.more' },
] as const;

type PortalTabName = (typeof TABS)[number]['name'];

/** Reached from the More tab on a phone (MB13): five items fit a 375 px bar, six cut "Съобщения". */
const PHONE_MORE_TABS: readonly PortalTabName[] = ['proposals', 'account'];

/** Whether a tab has a button in the bar: the phone bar has five (More replaces two), the desktop side bar six. */
export function showsInBar(name: PortalTabName, wide: boolean): boolean {
  if (name === 'more') return !wide;
  return wide || !PHONE_MORE_TABS.includes(name);
}

/** Screens reached from a card or a link only (AF17: the booking page from Home); declared, but not in the bar. */
const HIDDEN_TABS = [
  ['booking', 'portal.booking.title'],
  // AF57: the questionnaire and its review, opened from Home
  ['return', 'portal.q.title'],
  // AF59: powers of attorney to sign; AF61: the notifications page
  ['poas', 'portal.poa.title'],
  ['notifications', 'portal.notices.title'],
] as const;

function tabOptions(tab: { name: PortalTabName }, wide: boolean, unread: number, title: string) {
  if (!showsInBar(tab.name, wide)) return hiddenTabOptions(title);
  if (tab.name === 'messages' && unread > 0) return { title, tabBarBadge: unread };
  return { title };
}

function PortalTabs() {
  const colors = useColors();
  const copyOf = useCopy();
  const { width } = useWindowDimensions();
  const unread = usePortalUnread();
  const wide = width >= breakpoints.desktop;
  const inBar = TABS.filter((tab) => showsInBar(tab.name, wide));
  const longest = Math.max(...inBar.map((tab) => copyOf(tab.title).length));
  return (
    <Tabs screenOptions={tabBarOptions(colors, wide, inBar.length, longest)}>
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={tabOptions(tab, wide, unread, copyOf(tab.title))}
        />
      ))}
      {HIDDEN_TABS.map(([name, title]) => (
        <Tabs.Screen key={name} name={name} options={hiddenTabOptions(copyOf(title))} />
      ))}
    </Tabs>
  );
}

/**
 * The entities of the contact (switcher); when they cannot be read the tabs still work with one client group. AF27:
 * the firm's branding and the entity switcher sit above every tab.
 */
function WithEntities({ api }: { api: PortalApi }) {
  const { state } = useLoad(() => api.entities());
  const branding = useBranding(useCallback(() => api.branding(), [api]));
  if (state.status === 'loading') return <Spinner />;
  return (
    <PortalProvider api={api} entities={state.status === 'ready' ? state.data : []}>
      <PortalLive api={api}>
        <View style={{ flex: 1 }}>
          <SkipToMain />
          <PortalHeader branding={branding} />
          <MainLandmark>
            <PortalTabs />
          </MainLandmark>
        </View>
      </PortalLive>
    </PortalProvider>
  );
}

/** AF15: the portal's chat events (`GET /api/portal/v1/events`) while signed in; the phone polls instead. */
function PortalLive({ api, children }: { api: PortalApi; children: ReactNode }) {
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
