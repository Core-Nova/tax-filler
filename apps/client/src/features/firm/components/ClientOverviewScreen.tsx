import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { type ReactNode, type RefObject, useCallback, useRef, useState } from 'react';
import { type FlatList, ScrollView, View } from 'react-native';
import type { FirmClientRail, FirmScreen, RecordType } from '@taxfiller/api-types';
import { LinkButton, PrimaryButton, SecondaryButton } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { useClientRail } from '../hooks/useClientRail';
import { useLoad } from '../../../api/query/useLoad';
import { useLiveRefresh } from '../hooks/FirmLive';
import { envelopesOf } from '../model/screens';
import { headerButtons } from '../model/rail';
import { titleOf } from '../model/rows';
import { can } from '../model/more';
import { space } from '../../../theme/tokens';
import { ClientFile } from './ClientFile';
import { ClientRail, useRailBeside } from './ClientRail';
import { ChoiceRow } from './FileParts';
import { ClientOverviewView } from './ClientOverviewView';
import { ErasureEntry } from './ErasureEntry';
import { FirmFrame, LoadGate } from './FirmParts';
import { useOpenRecord } from '../hooks/useOpenRecord';
import type { Load } from '../../../api/query/useLoad';
import { type ClientTab, clientHref, clientTabHref, workCount } from '../model/clientTabs';
import { useIsPhone } from './AreaTabs';
import { ClientPageList, ClientTabBack, ClientTabStrip, TabExtras } from './ClientTabs';

/**
 * Data and offboarding, and who opened this client (AF28): partners only (`client.offboard`; the services decide, and
 * answer 404 while `firm.data_protection` is off).
 */
function DataProtectionLinks({ id }: Readonly<{ id: string }>) {
  const { me } = useFirm();
  const router = useRouter();
  const copyOf = useCopy();
  if (!can(me, 'client.offboard')) return null;
  const client = encodeURIComponent(id);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      <LinkButton
        testID="client-offboarding"
        align="flex-start"
        label={copyOf('firm.client.offboarding')}
        onPress={() => {
          router.push(toHref(`/firm/offboarding?client=${client}`));
        }}
      />
      <LinkButton
        testID="client-access-log"
        align="flex-start"
        label={copyOf('firm.client.accessLog')}
        onPress={() => {
          router.push(toHref(`/firm/access-log?client=${client}`));
        }}
      />
      <ErasureEntry clientId={id} />
    </View>
  );
}

/** The header: the way back, and at most three buttons (Message, and Request documents as the one primary). */
function ClientHeader({
  id,
  status,
  onGo,
}: Readonly<{
  id: string;
  status: string | undefined;
  onGo: (href: string) => void;
}>) {
  const router = useRouter();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.sm }}>
      <LinkButton
        testID="client-back"
        align="flex-start"
        label={copyOf('firm.back')}
        onPress={() => {
          router.back();
        }}
      />
      <DataProtectionLinks id={id} />
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
        testID="client-header-buttons"
      >
        {headerButtons(id, status).map((b) =>
          b.primary ? (
            <PrimaryButton
              key={b.key}
              testID={`client-header-${b.key}`}
              label={copyOf(b.label)}
              onPress={() => {
                onGo(b.href);
              }}
            />
          ) : (
            <SecondaryButton
              key={b.key}
              testID={`client-header-${b.key}`}
              label={copyOf(b.label)}
              onPress={() => {
                onGo(b.href);
              }}
            />
          ),
        )}
      </View>
    </View>
  );
}

interface PageState {
  id: string;
  screen: FirmScreen;
  reload: () => void;
  entityId: string;
  setEntityId: (id: string) => void;
  open: (type: RecordType, recordId: string) => void;
  go: (href: string) => void;
  rail: Load<FirmClientRail>;
  railReload: () => void;
  beside: boolean;
  listRef: RefObject<FlatList | null>;
}

/** "Add a person": the contacts are at the end of the overview; another tab goes there first. */
function addPerson(page: PageState, tab: ClientTab | undefined): void {
  if (tab === 'overview' || tab === undefined) {
    page.listRef.current?.scrollToEnd({ animated: true });
  } else {
    page.go(clientTabHref(page.id, 'overview', page.entityId));
  }
}

/** The rail with the page's company switch; "Add a person" goes to the contacts at the end of the overview. */
function Rail({ page, tab }: Readonly<{ page: PageState; tab: ClientTab | undefined }>) {
  return (
    <ClientRail
      clientId={page.id}
      load={page.rail}
      beside={page.beside}
      onRetry={page.railReload}
      onOpen={page.open}
      onGo={page.go}
      onPerson={() => {
        addPerson(page, tab);
      }}
      companyId={page.entityId}
      onCompany={page.setEntityId}
    />
  );
}

/** One tab: its lists, then its cards, the conversation (Messages) and links to the firm-wide screens. */
function TabContent({
  page,
  tab,
  top,
  withRail,
}: Readonly<{
  page: PageState;
  tab: ClientTab;
  top: ReactNode;
  /** Whether the rail (with its company switch) is on the page. */
  withRail: boolean;
}>) {
  const copyOf = useCopy();
  const { screen, entityId } = page;
  const entities = envelopesOf(screen, 'entities');
  const railHasSwitcher =
    page.rail.status === 'ready' && (page.rail.data.companies?.length ?? 0) > 1;
  return (
    <ClientOverviewView
      listRef={page.listRef}
      screen={screen}
      tab={tab}
      onRetry={page.reload}
      onOpen={page.open}
      entityId={entityId || undefined}
      header={
        <View style={{ gap: space.md }}>
          {top}
          {entities.length > 1 && !(railHasSwitcher && withRail) ? (
            <ChoiceRow
              id="entity-filter"
              choices={entities.map((e) => ({ value: e.id, label: titleOf(e) }))}
              value={entityId}
              onChange={page.setEntityId}
              none={copyOf('firm.file.allEntities')}
            />
          ) : null}
        </View>
      }
      footer={
        <>
          <ClientFile
            tab={tab}
            clientId={page.id}
            screen={screen}
            entityId={entityId || undefined}
            onReload={page.reload}
          />
          <TabExtras clientId={page.id} tab={tab} company={entityId} />
        </>
      }
    />
  );
}

/** A wide screen: the tab with the rail beside it (desktop) or as a summary card above it (tablet). */
function WideBody({ page, tab }: Readonly<{ page: PageState; tab: ClientTab }>) {
  const rail = <Rail page={page} tab={tab} />;
  return (
    <View
      style={{ flex: 1, flexDirection: page.beside ? 'row' : 'column', gap: space.md }}
      testID="client-page"
    >
      <View style={{ flex: 1 }}>
        <TabContent page={page} tab={tab} top={page.beside ? null : rail} withRail />
      </View>
      {page.beside ? <View style={{ width: 300 }}>{rail}</View> : null}
    </View>
  );
}

/**
 * A phone at the client's own address: the summary card, then the tabs as a list of pages. It scrolls on its own: the
 * frame clips what does not fit, so without it the foot of the card and the list sat under the tab bar, out of reach.
 */
function PhoneIndex({ page }: Readonly<{ page: PageState }>) {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.md }} testID="client-page">
      <Rail page={page} tab={undefined} />
      <ClientPageList
        clientId={page.id}
        company={page.entityId}
        workCount={workCount(page.screen, page.entityId || undefined)}
      />
    </ScrollView>
  );
}

/** The heading: the client's name once it is known; a phone's tab page is headed by its tab. */
function usePageTitle(load: Load<FirmScreen>, phoneTab: ClientTab | undefined): string {
  const copyOf = useCopy();
  if (phoneTab) return copyOf(`firm.client.tab.${phoneTab}`);
  const client = load.status === 'ready' ? envelopesOf(load.data, 'group')[0] : undefined;
  return client ? titleOf(client) : copyOf('firm.client.title');
}

/** The data of a client page: the client screen, the rail and the company chosen (from `?company=` at first). */
function usePage(
  id: string,
  company: string,
): Omit<PageState, 'screen'> & { load: Load<FirmScreen> } {
  const { api } = useFirm();
  const router = useRouter();
  const openRecord = useOpenRecord();
  const { lang } = useI18n();
  const beside = useRailBeside();
  const listRef = useRef<FlatList>(null);
  const [entityId, setEntityId] = useState(company);
  const { state, reload } = useLoad(() => api.clientOverview(id), `${lang}:${id}`);
  const rail = useClientRail(id);
  useLiveRefresh(reload, ['client', 'job', 'request', 'invoice', 'engagement']);
  const open = useCallback(
    (type: string, recordId: string) => {
      openRecord(type, recordId);
    },
    [openRecord],
  );
  const go = useCallback(
    (href: string) => {
      router.push(toHref(href));
    },
    [router],
  );
  return {
    id,
    load: state,
    reload,
    entityId,
    setEntityId,
    open,
    go,
    rail: rail.state,
    railReload: rail.reload,
    beside,
    listRef,
  };
}

/**
 * One client (AF50): tabs with addresses of their own (Overview, Work, Documents, Messages, Compliance, Engagement and
 * billing) beside the at-a-glance rail. `tab` undefined is the client's own address: the overview on a wide screen,
 * the summary and the list of pages on a phone, whose tab pages lead back to it.
 */
export function ClientOverviewScreen({
  id,
  tab,
  company = '',
}: Readonly<{
  id: string;
  tab?: ClientTab;
  company?: string;
}>) {
  const phone = useIsPhone();
  const page = usePage(id, company);
  const title = usePageTitle(page.load, phone ? tab : undefined);
  const status = page.rail.status === 'ready' ? page.rail.data.status : undefined;
  const shown = tab ?? 'overview';
  const header =
    phone && tab ? (
      <ClientTabBack
        onBack={() => {
          page.go(clientHref(id));
        }}
      />
    ) : (
      <View style={{ gap: space.md }}>
        <ClientHeader id={id} status={status} onGo={page.go} />
        {phone ? null : (
          <ClientTabStrip
            clientId={id}
            company={page.entityId}
            tab={shown}
            workCount={
              page.load.status === 'ready'
                ? workCount(page.load.data, page.entityId || undefined)
                : 0
            }
          />
        )}
      </View>
    );
  return (
    <FirmFrame title={title} header={header}>
      <LoadGate load={page.load} onRetry={page.reload}>
        {(screen) => {
          const ready = { ...page, screen };
          if (phone && !tab) return <PhoneIndex page={ready} />;
          if (phone) return <TabContent page={ready} tab={shown} top={null} withRail={false} />;
          return <WideBody page={ready} tab={shown} />;
        }}
      </LoadGate>
    </FirmFrame>
  );
}
