import { toHref } from '../../../platform';
import { Redirect, Tabs, useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { type ReactNode, useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, View, useWindowDimensions } from 'react-native';
// the firm workspace's text: loaded with the firm area, not with the app (MB07)
import '../../../i18n/firmCatalog';
import '../../../i18n/firmPortalCatalog';
import { PrimaryButton, Screen } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useAuth, useColors } from '../../../providers';
import { breakpoints } from '../../../theme/tokens';
import { tabBarOptions } from '../../../components/tabBarOptions';
import { parseSheet } from '../model/recordSheet';
import { parseUpdates } from '../model/updates';
import { useFlag } from '../../flags/useFlag';
import { FirmLiveProvider } from '../hooks/FirmLive';
import { FirmProvider, useFirm, useHttpFirmApi } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useFirmAccess } from '../hooks/useFirmAccess';
import { useMembershipWatch } from '../hooks/useMembershipWatch';
import { markWorkspaceGone } from '../../workspace';
import { useUpdates } from '../hooks/useUpdates';
import { FirmTermsNotice } from './FirmTermsNotice';
import { RunningTimerBar } from './RunningTimerBar';
import { hiddenTabOptions } from './hiddenTab';
import { WorkspaceFrame } from './WorkspaceFrame';
import { showsSidebar } from '../model/workspaceNav';
import { coveredParam } from '../model/covering';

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
  ['onboarding', 'firm.onb.title'],
  ['billing', 'firm.area.billing.title'],
  ['settings', 'firm.area.settings.title'],
  ['time', 'firm.time.title'],
  ['nra', 'firm.nra.title'],
  ['templates', 'firm.tpl.title'],
  ['template-library', 'firm.tplib.title'],
  ['recurring', 'firm.rec.title'],
  ['service-catalogue', 'firm.cat.title'],
  ['start-work', 'firm.start.title'],
  ['registrations', 'firm.regs.title'],
  ['penalties', 'firm.pen.title'],
  ['notifications', 'firm.notif.title'],
  ['access-log', 'firm.log.title'],
  ['offboarding', 'firm.off.title'],
  ['erasure', 'firm.erasure.title.firm'],
  ['hand-back', 'firm.handBack.title'],
  ['availability', 'firm.avail.title'],
  ['workflows', 'firm.wf.title'],
  ['proposals', 'firm.prop.title'],
  ['planner', 'firm.plannerPage.title'],
  ['covering', 'firm.covering.titlePlain'],
  ['vat', 'firm.vat.title'],
  ['payroll', 'firm.payroll.title'],
  ['corporate', 'firm.corp.title'],
  ['books', 'firm.books.title'],
] as const;

/** The tab that leads to the notices on the phone: More, which lists Notifications (the same notices as Updates on the web). */
export const UPDATES_TAB = 'more';

/** The badge and spoken label of a tab: the unread count on the Updates tab, nothing elsewhere or when none or unknown. */
export function tabBadge(
  name: string,
  unread: number | null | undefined,
  moreCount: (n: number) => string,
) {
  if (name !== UPDATES_TAB || !unread || unread <= 0) return {};
  return { tabBarBadge: unread, tabBarAccessibilityLabel: moreCount(unread) };
}

/** The workspace frame's own sidebar replaces the tab bar: the navigator keeps its screens and shows no bar. */
const noTabBar = () => null;

/**
 * Back goes to the tab that was open before (AF49). The navigator's default `firstRoute` sends Back to the first tab
 * (`/firm`) as soon as the history is gone, which is what a reload does: Back on a settings tab then skipped the tab the
 * person came from.
 */
export const FIRM_BACK_BEHAVIOR = 'history' as const;

export function FirmTabs({ frame, unread = null }: { frame: boolean; unread?: number | null }) {
  const colors = useColors();
  const copyOf = useCopy();
  const { width } = useWindowDimensions();
  return (
    <Tabs
      backBehavior={FIRM_BACK_BEHAVIOR}
      screenOptions={tabBarOptions(colors, width >= breakpoints.desktop)}
      {...(frame ? { tabBar: noTabBar } : {})}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: copyOf(tab.title),
            ...tabBadge(tab.name, unread, (n) => copyOf('firm.tab.moreCount', { n: String(n) })),
          }}
        />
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

/**
 * The phone's tabs with the unread count of the notices on the one that leads to them. The count is read again whenever
 * the person moves to another screen, so it follows reading a notice. The wide frame (`frame`) shows its own count instead.
 */
export function CountedTabs({ frame = false }: Readonly<{ frame?: boolean }>) {
  const pathname = usePathname();
  const updates = useUpdates(!frame);
  const { reload } = updates;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else if (!frame) reload();
  }, [pathname, reload, frame]);
  return <FirmTabs frame={frame} unread={updates.unread} />;
}

/** What stands above every firm screen: a missing acceptance (V46) and the running timer. */
function FirmBanners() {
  return (
    <>
      <FirmTermsNotice />
      <RunningTimerBar />
    </>
  );
}

/** The tabs, in the workspace frame (flag `firm.workspace_frame`, web from 1024 px) or alone (phone, tablet). */
function FirmBody() {
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const flagOn = useFlag('firm.workspace_frame');
  const framed = flagOn && showsSidebar(width, Platform.OS, breakpoints.desktop);
  useMembershipWatch(pathname);
  const params = useGlobalSearchParams<{ record?: string; updates?: string; for?: string }>();
  // one tree at every width: turning a tablet keeps the open screens and what was typed in them
  return (
    <View style={{ flex: 1 }}>
      {framed ? <FirmBanners /> : null}
      <WorkspaceFrame
        framed={framed}
        banner={framed ? null : <FirmBanners />}
        pathname={pathname}
        onNavigate={(href) => router.navigate(toHref(href))}
        sheet={parseSheet(params.record)}
        updatesTab={parseUpdates(params.updates)}
        onCloseSheet={() => router.replace(toHref(pathname))}
        coveringFor={coveredParam(params.for) ?? null}
      >
        <CountedTabs frame={framed} />
      </WorkspaceFrame>
    </View>
  );
}

/** The firm layout: reached only when `GET /api/firm/v1/me` succeeds; anyone else goes to the taxpayer app. */
export function FirmShell() {
  const colors = useColors();
  const copyOf = useCopy();
  const api = useHttpFirmApi();
  const access = useFirmAccess(api);
  const none = access.status === 'none';
  useEffect(() => {
    // opened a firm address without a workspace (deleted, removed, or never a member): say so on the start page
    if (none) markWorkspaceGone();
  }, [none]);
  if (none) return <Redirect href="/" />;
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
        <FirmBody />
      </LiveHost>
    </FirmProvider>
  );
}
