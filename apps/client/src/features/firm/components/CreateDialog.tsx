import type { RecordType } from '@taxfiller/api-types';
import { useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { useAnnounce } from '../../../components/announcer';
import { LinkButton, Screen, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { consume, useKeydown } from '../../../interview/keyboard';
import { useColors } from '../../../providers';
import { useFocusTrap } from '../../../web/focusTrap';
import { useFirm } from '../hooks/FirmProvider';
import { useDirectory } from '../hooks/useDirectory';
import { itemsOfLoad, useCalls, useRecordWrites, useRecords } from '../hooks/useRecordCalls';
import { type CreateFlow, canCreate } from '../model/quickCreate';
import { ProposalFormView } from './EngagementForms';
import { CallNoticeLine } from './FileParts';
import { NewLead } from './LeadsScreen';
import { NewJobForm, NewTaskForm, serviceChoicesOf } from './QuickCreateForms';
import type { ListContext } from './RecordSections';
import { writeProblem } from './EngagementsScreen';

const DIALOG_ID = 'create-dialog';
const findDialog = () =>
  typeof document === 'undefined' ? null : document.getElementById(DIALOG_ID);

/** The record type each flow creates. */
const TYPE_OF: Record<CreateFlow, RecordType> = {
  task: 'tasks',
  job: 'jobs',
  client: 'leads',
  proposal: 'proposals',
};

type Writes = ReturnType<typeof useRecordWrites>;
type Directory = ReturnType<typeof useDirectory>;

/** The proposal builder of the Engagements page, with the catalogue read here. */
function ProposalFlow({
  busy,
  writes,
  directory,
}: Readonly<{
  busy: boolean;
  writes: Writes;
  directory: Directory;
}>) {
  const services = useRecords('services', { limit: 100 });
  return (
    <ProposalFormView
      busy={busy}
      clients={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
      services={serviceChoicesOf(itemsOfLoad(services.state))}
      onSubmit={(_, body) => writes.create(body)}
    />
  );
}

function FlowBody({
  flow,
  ctx,
  directory,
}: Readonly<{
  flow: CreateFlow;
  ctx: ListContext;
  directory: Directory;
}>) {
  const { busy, writes } = ctx;
  if (flow === 'task') {
    const props = { people: directory.people, clients: directory.clients, busy };
    return <NewTaskForm {...props} onCreate={writes.create} />;
  }
  if (flow === 'job') {
    const props = { people: directory.people, clients: directory.clients, busy };
    return <NewJobForm {...props} onCreate={writes.create} />;
  }
  if (flow === 'client') return <NewLead ctx={ctx} people={directory.people} />;
  return <ProposalFlow busy={busy} writes={writes} directory={directory} />;
}

/**
 * A create flow over the page (the palette's "New …" commands, the N shortcut, New task on Today, New job on
 * Pipelines): modal, Esc or Close leaves it, focus stays inside on the web. An accepted create says so to a screen
 * reader and closes; a refused one shows the reason and keeps what was typed. A member whose roles do not allow the
 * flow is told so (the service refuses too).
 */
export function CreateDialog({
  flow,
  onClose,
  onCreated,
}: Readonly<{
  flow: CreateFlow;
  onClose: () => void;
  /** Called after an accepted create, before the dialog closes (a list behind reads again). */
  onCreated?: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const announce = useAnnounce();
  const directory = useDirectory();
  const done = useCallback(() => {
    announce(copyOf(`firm.qc.${flow}.created`));
    onCreated?.();
    onClose();
  }, [announce, copyOf, flow, onClose, onCreated]);
  const calls = useCalls(done, writeProblem);
  const writes = useRecordWrites(TYPE_OF[flow], calls);
  const ctx = useMemo<ListContext>(
    () => ({ busy: calls.busy, reload: () => undefined, calls, writes, items: [] }),
    [calls, writes],
  );
  const back = useCallback(() => {
    onClose();
    return true;
  }, [onClose]);
  useFocusTrap(findDialog, true);
  useKeydown((e) => {
    if (e.key !== 'Escape') return;
    consume(e);
    onClose();
  }, true);
  const allowed = canCreate(me, flow);
  return (
    <View
      testID="create-dialog"
      nativeID={DIALOG_ID}
      role="dialog"
      aria-modal
      accessibilityLabel={copyOf(`firm.qc.${flow}.heading`)}
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: colors.background,
      }}
    >
      <Screen wide scroll onBack={back}>
        <Text variant="title" accessibilityRole="header" aria-level={2} testID="create-title">
          {copyOf(`firm.qc.${flow}.heading`)}
        </Text>
        {allowed ? (
          <FlowBody flow={flow} ctx={ctx} directory={directory} />
        ) : (
          <Text color={colors.textSecondary} testID="create-not-allowed">
            {copyOf('firm.qc.notAllowed')}
          </Text>
        )}
        <CallNoticeLine notice={calls.notice} testID="create-notice" />
        <LinkButton
          align="flex-start"
          testID="create-close"
          label={copyOf('firm.qc.close')}
          onPress={onClose}
        />
      </Screen>
    </View>
  );
}
