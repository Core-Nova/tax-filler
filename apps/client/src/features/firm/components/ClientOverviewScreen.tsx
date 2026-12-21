import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useRef, useState } from 'react';
import { type FlatList, View } from 'react-native';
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
import { FirmClientChat } from '../../chat/components/FirmClientChat';
import { ClientFile } from './ClientFile';
import { ClientRail, useRailBeside } from './ClientRail';
import { ChoiceRow } from './FileParts';
import { ClientOverviewView } from './ClientOverviewView';
import { FirmFrame, LoadGate } from './FirmParts';
import { useOpenRecord } from '../hooks/useOpenRecord';

/**
 * Data and offboarding, and who opened this client (AF28): partners only (`client.offboard`; the services decide, and
 * answer 404 while `firm.data_protection` is off).
 */
function DataProtectionLinks({ id }: { id: string }) {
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
        onPress={() => router.push(toHref(`/firm/offboarding?client=${client}`))}
      />
      <LinkButton
        testID="client-access-log"
        align="flex-start"
        label={copyOf('firm.client.accessLog')}
        onPress={() => router.push(toHref(`/firm/access-log?client=${client}`))}
      />
    </View>
  );
}

/** The header: the way back, and at most three buttons (Message, and Request documents as the one primary). */
function ClientHeader({
  id,
  status,
  onGo,
}: {
  id: string;
  status: string | undefined;
  onGo: (href: string) => void;
}) {
  const router = useRouter();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.sm }}>
      <LinkButton
        testID="client-back"
        align="flex-start"
        label={copyOf('firm.back')}
        onPress={() => router.back()}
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
              onPress={() => onGo(b.href)}
            />
          ) : (
            <SecondaryButton
              key={b.key}
              testID={`client-header-${b.key}`}
              label={copyOf(b.label)}
              onPress={() => onGo(b.href)}
            />
          ),
        )}
      </View>
    </View>
  );
}

/** The overview of one client with its at-a-glance rail (AF50); records open the record screen. */
export function ClientOverviewScreen({ id }: { id: string }) {
  const { api, me } = useFirm();
  const router = useRouter();
  const openRecord = useOpenRecord();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const beside = useRailBeside();
  const list = useRef<FlatList>(null);
  const [entityId, setEntityId] = useState('');
  const { state, reload } = useLoad(() => api.clientOverview(id), `${lang}:${id}`);
  const rail = useClientRail(id);
  useLiveRefresh(reload, ['client', 'job', 'request', 'invoice', 'engagement']);
  const open = useCallback(
    (type: string, recordId: string) => openRecord(type, recordId),
    [openRecord],
  );
  const go = useCallback((href: string) => router.push(toHref(href)), [router]);
  const railStatus = rail.state.status === 'ready' ? rail.state.data.status : undefined;
  const railHasSwitcher =
    rail.state.status === 'ready' && (rail.state.data.companies?.length ?? 0) > 1;
  const railNode = (
    <ClientRail
      clientId={id}
      load={rail.state}
      beside={beside}
      onRetry={rail.reload}
      onOpen={open}
      onGo={go}
      onPerson={() => list.current?.scrollToEnd({ animated: true })}
      companyId={entityId}
      onCompany={setEntityId}
    />
  );
  return (
    <FirmFrame
      title={copyOf('firm.client.title')}
      header={<ClientHeader id={id} status={railStatus} onGo={go} />}
    >
      <LoadGate load={state} onRetry={reload}>
        {(screen) => (
          <View
            style={{ flex: 1, flexDirection: beside ? 'row' : 'column', gap: space.md }}
            testID="client-page"
          >
            <View style={{ flex: 1 }}>
              <ClientOverviewView
                listRef={list}
                screen={screen}
                onRetry={reload}
                onOpen={open}
                entityId={entityId || undefined}
                header={
                  <View style={{ gap: space.md }}>
                    {beside ? null : railNode}
                    {envelopesOf(screen, 'entities').length > 1 && !railHasSwitcher ? (
                      <ChoiceRow
                        id="entity-filter"
                        choices={envelopesOf(screen, 'entities').map((e) => ({
                          value: e.id,
                          label: titleOf(e),
                        }))}
                        value={entityId}
                        onChange={setEntityId}
                        none={copyOf('firm.file.allEntities')}
                      />
                    ) : null}
                  </View>
                }
                footer={
                  <>
                    <ClientFile
                      clientId={id}
                      screen={screen}
                      entityId={entityId || undefined}
                      onReload={reload}
                    />
                    {can(me, 'mail.read') ? <FirmClientChat clientId={id} /> : null}
                  </>
                }
              />
            </View>
            {beside ? <View style={{ width: 300 }}>{railNode}</View> : null}
          </View>
        )}
      </LoadGate>
    </FirmFrame>
  );
}
