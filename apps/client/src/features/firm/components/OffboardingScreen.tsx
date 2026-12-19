import type { ClientExport, ClientOffboarding } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
import { LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import type { FirmApi } from '../api/firmApi';
import { useFirm } from '../hooks/FirmProvider';
import {
  exportBusy,
  exportLine,
  exportProblem,
  loadProblem,
  mayHandOver,
  safeLink,
  statusLine,
} from '../model/offboarding';
import { EntityRetentionSection } from './EntityRetentionSection';
import { Section } from './FileParts';
import { FirmFrame } from './FirmParts';
import { useOpenRecord } from '../hooks/useOpenRecord';

type Copy = ReturnType<typeof useCopy>;
type State =
  | { status: 'loading' }
  | { status: 'problem'; key: 'notOn' | 'partnerOnly' | 'failed' }
  | { status: 'ready'; view: ClientOffboarding };

/** Reads the checklist; `reload` keeps what is shown while it reads again. */
function useOffboarding(clientId: string) {
  const { api } = useFirm();
  const [state, setState] = useState<State>({ status: 'loading' });
  const generation = useRef(0);
  const reload = useCallback(() => {
    const mine = ++generation.current;
    api
      .offboarding(clientId)
      .then((view) => mine === generation.current && setState({ status: 'ready', view }))
      .catch(
        (e: unknown) =>
          mine === generation.current && setState({ status: 'problem', key: loadProblem(e) }),
      );
  }, [api, clientId]);
  useEffect(() => {
    reload();
    return () => {
      generation.current += 1;
    };
  }, [reload]);
  return { state, reload };
}

function Steps({ view, copyOf }: { view: ClientOffboarding; copyOf: Copy }) {
  const colors = useColors();
  const status = statusLine(view);
  return (
    <Section id="off-steps" title={copyOf('firm.off.steps')}>
      <Text testID="off-status">{copyOf(status.key, status.values)}</Text>
      <View accessibilityRole="list" style={{ gap: space.xs }}>
        {view.steps.map((step) => (
          <View key={step.key} accessibilityRole="listitem" testID={`off-step-${step.key}`}>
            <Text color={step.done ? colors.success : colors.textSecondary}>
              {`${step.done ? '✓' : '○'} ${copyOf(`firm.off.step.${step.key}`)} · ${copyOf(step.done ? 'firm.off.done' : 'firm.off.todo')}${!step.done && step.count ? ` · ${copyOf('firm.off.count', { n: String(step.count) })}` : ''}`}
            </Text>
          </View>
        ))}
      </View>
      {view.partial.length > 0 ? (
        <Text testID="off-partial" color={colors.warning}>
          {copyOf('firm.off.partial', { services: view.partial.join(', ') })}
        </Text>
      ) : null}
    </Section>
  );
}

/** Runs one export call at a time; a refusal becomes the copy key of its problem. */
function useRun(onChanged: () => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = useCallback(
    async (call: () => Promise<unknown>) => {
      setBusy(true);
      setProblem(null);
      try {
        await call();
        onChanged();
      } catch (e) {
        setProblem(exportProblem(e));
      } finally {
        setBusy(false);
      }
    },
    [onChanged],
  );
  return { busy, problem, run };
}

/** Asks for a fresh link and opens it; each link is a decision record in the client's access log. */
async function download(api: FirmApi, exportId: string): Promise<void> {
  const link = await api.clientExportLink(exportId);
  if (safeLink(link.url)) await Linking.openURL(link.url);
}

/** The latest package and the buttons to make one, refresh it or download it. */
function ExportCard({
  clientId,
  exported,
  onChanged,
  copyOf,
}: {
  clientId: string;
  exported: ClientExport | null;
  onChanged: () => void;
  copyOf: Copy;
}) {
  const { api } = useFirm();
  const colors = useColors();
  const { busy, problem, run } = useRun(onChanged);
  const line = exported ? exportLine(exported) : null;
  return (
    <Section id="off-export" title={copyOf('firm.off.step.export')} note={copyOf('firm.off.note')}>
      <Text testID="off-export-status">
        {line ? copyOf(line.key, line.values) : copyOf('firm.off.noExport')}
      </Text>
      {busy ? <ActivityIndicator color={colors.brand} /> : null}
      {exported?.status === 'ready' ? (
        <PrimaryButton
          testID="off-download"
          label={copyOf('firm.off.download')}
          disabled={busy}
          onPress={() => void run(() => download(api, exported.id))}
        />
      ) : null}
      {exportBusy(exported) ? (
        <SecondaryButton
          testID="off-refresh"
          label={copyOf('firm.off.refresh')}
          onPress={onChanged}
        />
      ) : (
        <>
          <SecondaryButton
            testID="off-make-handover"
            label={copyOf('firm.off.makeHandover')}
            onPress={() => busy || void run(() => api.startClientExport(clientId, 'handover'))}
          />
          <LinkButton
            testID="off-make-export"
            align="flex-start"
            label={copyOf('firm.off.makeExport')}
            onPress={() => busy || void run(() => api.startClientExport(clientId, 'export'))}
          />
        </>
      )}
      {problem ? (
        <Text testID="off-export-problem" color={colors.error} accessibilityRole="alert">
          {copyOf(problem)}
        </Text>
      ) : null}
    </Section>
  );
}

function OpenItems({ view, copyOf }: { view: ClientOffboarding; copyOf: Copy }) {
  const openRecord = useOpenRecord();
  const colors = useColors();
  const groups = [
    { id: 'off-work', title: 'firm.off.openWork', empty: 'firm.off.noWork', items: view.openWork },
    {
      id: 'off-portal',
      title: 'firm.off.portal',
      empty: 'firm.off.noPortal',
      items: view.portalAccess,
    },
  ];
  return (
    <>
      {groups.map((g) => (
        <Section key={g.id} id={g.id} title={copyOf(g.title)}>
          {g.items.length === 0 ? (
            <Text color={colors.textSecondary}>{copyOf(g.empty)}</Text>
          ) : null}
          {g.items.map((item) => (
            <LinkButton
              key={item.id}
              testID={`${g.id}-${item.id}`}
              align="flex-start"
              label={`${item.title ?? item.id.slice(0, 8)} · ${item.status}`}
              onPress={() => openRecord(item.type, item.id)}
            />
          ))}
        </Section>
      ))}
    </>
  );
}

/** Starting the offboarding is the client's own `offboard` action; the last step (`former`) is offered here. */
function HandOver({
  view,
  onDone,
  copyOf,
}: {
  view: ClientOffboarding;
  onDone: () => void;
  copyOf: Copy;
}) {
  const { api } = useFirm();
  const colors = useColors();
  const [failed, setFailed] = useState(false);
  const handOver = useCallback(async () => {
    setFailed(false);
    try {
      await api.transition('clients', view.clientId, view.version, { to: 'former' });
      onDone();
    } catch {
      setFailed(true);
    }
  }, [api, view.clientId, view.version, onDone]);
  if (view.status === 'former') return null;
  if (!mayHandOver(view))
    return <Text testID="off-start-hint">{copyOf('firm.off.startHint')}</Text>;
  return (
    <Section
      id="off-handover"
      title={copyOf('firm.off.handover')}
      note={copyOf('firm.off.handoverHint')}
    >
      <PrimaryButton
        testID="off-handover-go"
        label={copyOf('firm.off.handover')}
        onPress={() => void handOver()}
      />
      {failed ? (
        <Text color={colors.error} accessibilityRole="alert">
          {copyOf('firm.off.failed')}
        </Text>
      ) : null}
    </Section>
  );
}

/**
 * Data and offboarding of one client group (AF28, partners, flag `firm.data_protection`): the checklist, the hand-over
 * package (or a plain export) with its download link, open work and portal access, retention and deletion per entity,
 * and the handover itself.
 */
export function OffboardingScreen({ clientId }: { clientId: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const directory = useDirectory();
  const { state, reload } = useOffboarding(clientId);
  return (
    <FirmFrame
      title={copyOf('firm.off.title')}
      header={
        <>
          <LinkButton
            testID="off-back"
            align="flex-start"
            label={copyOf('firm.back')}
            onPress={() => router.back()}
          />
          <Text variant="answer">{directory.clientName(clientId)}</Text>
        </>
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        {state.status === 'loading' ? <ActivityIndicator color={colors.brand} /> : null}
        {state.status === 'problem' ? (
          <View style={{ gap: space.sm }}>
            <Text testID={`off-${state.key}`} color={colors.warning}>
              {copyOf(`firm.off.${state.key}`)}
            </Text>
            {state.key === 'failed' ? (
              <SecondaryButton
                testID="off-retry"
                label={copyOf('firm.partialRetry')}
                onPress={reload}
              />
            ) : null}
          </View>
        ) : null}
        {state.status === 'ready' ? (
          <>
            <Steps view={state.view} copyOf={copyOf} />
            <ExportCard
              clientId={clientId}
              exported={(state.view.export as ClientExport | null) ?? null}
              onChanged={reload}
              copyOf={copyOf}
            />
            <OpenItems view={state.view} copyOf={copyOf} />
            <EntityRetentionSection clientId={clientId} copyOf={copyOf} />
            <HandOver view={state.view} onDone={reload} copyOf={copyOf} />
          </>
        ) : null}
      </ScrollView>
    </FirmFrame>
  );
}
