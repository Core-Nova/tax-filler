import type { RecordEnvelope, RegistrationType } from '@taxfiller/api-types';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { hasStatus } from '../../../api/query/apiError';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { formatDate, sofiaDay } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../hooks/FirmProvider';
import { useDirectory } from '../hooks/useDirectory';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { can } from '../model/more';
import {
  REGISTRATION_MOVES,
  STATUSES,
  documentCount,
  nextDate,
  registrationOf,
} from '../model/registrations';
import { titleOf } from '../model/rows';
import { Caption, ChoiceRow } from './FileParts';
import { FirmFrame, PartialNote } from './FirmParts';
import { type ListContext, RecordList, type RowInfo } from './RecordSections';
import { RegistrationForm } from './RegistrationForm';
import { useRegistrationTypes } from './RegistrationParts';

/** One row: the case, whose it is, its status with the documents that came in, and the day that matters now. */
function useDescribe(types: RegistrationType[], withClient: boolean) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const directory = useDirectory();
  const today = sofiaDay(new Date());
  return (record: RecordEnvelope): RowInfo => {
    const data = registrationOf(record);
    const type = types.find((t) => t.key === data.kind);
    const name = type ? localText(type.name, lang) : '';
    const title = titleOf(record);
    const next = nextDate(record, today);
    const when = next ? copyOf(next.key, { date: formatDate(next.date, lang) }) : '';
    const { got, all } = documentCount(data.documents ?? []);
    const docs = copyOf('firm.regs.documents.count', { got: String(got), all: String(all) });
    return {
      title,
      lines: [
        name === title ? '' : name,
        withClient ? directory.clientName(data.clientId ?? '') : '',
        [record.status.label ?? record.status.key, all > 0 ? docs : ''].filter(Boolean).join(' · '),
        next?.late ? '' : when,
      ],
      warn: next?.late ? `${when} · ${copyOf('firm.regs.late')}` : undefined,
      severe: true,
    };
  };
}

interface Filter {
  status: string;
  kind: string;
}

function Filters({
  types,
  filter,
  onFilter,
}: Readonly<{
  types: RegistrationType[];
  filter: Filter;
  onFilter: (filter: Filter) => void;
}>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.sm }}>
      <Caption text={copyOf('firm.regs.filter.status')} />
      <ChoiceRow
        id="regs-status"
        choices={STATUSES.map((s) => ({ value: s, label: copyOf(`firm.regs.status.${s}`) }))}
        value={filter.status}
        none={copyOf('firm.regs.filter.all')}
        onChange={(status) => {
          onFilter({ ...filter, status });
        }}
      />
      <Caption text={copyOf('firm.regs.filter.kind')} />
      <ChoiceRow
        id="regs-kind"
        choices={types.map((t) => ({ value: t.key, label: localText(t.name, lang) }))}
        value={filter.kind}
        none={copyOf('firm.regs.filter.all')}
        onChange={(kind) => {
          onFilter({ ...filter, kind });
        }}
      />
    </View>
  );
}

/** "New registration" under the rows, which opens the form in its place. */
function NewRegistration({
  ctx,
  types,
  clientId,
}: Readonly<{ ctx: ListContext; types: RegistrationType[]; clientId: string }>) {
  const copyOf = useCopy();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <SecondaryButton
        testID="regs-new"
        label={copyOf('firm.regs.new')}
        onPress={() => {
          setOpen(true);
        }}
      />
    );
  }
  return (
    <>
      <RegistrationForm
        types={types}
        ctx={ctx}
        clientId={clientId}
        onDone={() => {
          setOpen(false);
        }}
      />
      <LinkButton
        testID="regs-form-cancel"
        label={copyOf('firm.regs.cancel')}
        onPress={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

/** The registrations of the firm, or of one client, with the way to start a new one. */
function Registrations({
  clientId = '',
  entityId = '',
}: Readonly<{ clientId?: string; entityId?: string }>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const openRecord = useOpenRecord();
  const { types, failed, error, reload } = useRegistrationTypes();
  const [filter, setFilter] = useState<Filter>({ status: '', kind: '' });
  const describe = useDescribe(types, clientId === '');
  if (failed && hasStatus(error, 404)) {
    return clientId ? null : <Text testID="regs-off">{copyOf('firm.regs.off')}</Text>;
  }
  if (failed) return <PartialNote name="registrations" onRetry={reload} />;
  const params = {
    limit: 100,
    ...(clientId ? { client: clientId } : {}),
    ...(entityId ? { entity: entityId } : {}),
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.kind ? { kind: filter.kind } : {}),
  };
  const filtered = filter.status !== '' || filter.kind !== '';
  return (
    <RecordList
      id="registrations"
      title={copyOf('firm.regs.title')}
      note={copyOf('firm.regs.note.list')}
      type="registrations"
      params={params}
      paramsKey={JSON.stringify(params)}
      describe={describe}
      onOpen={openRecord}
      hideMoves={REGISTRATION_MOVES}
      empty={copyOf(filtered ? 'firm.regs.empty.filtered' : 'firm.regs.empty')}
      head={clientId ? undefined : <Filters types={types} filter={filter} onFilter={setFilter} />}
      form={
        can(me, 'job.write')
          ? (ctx) => <NewRegistration ctx={ctx} types={types} clientId={clientId} />
          : undefined
      }
    />
  );
}

/** Registrations and certificates of all clients (TX14, TX19, flag `firm.registrations`). */
export function RegistrationsScreen() {
  const copyOf = useCopy();
  return (
    <FirmFrame title={copyOf('firm.regs.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Registrations />
      </ScrollView>
    </FirmFrame>
  );
}

/** The same list on a client's Work tab, for the company chosen on the page. */
export function ClientRegistrationsCard(props: Readonly<{ clientId: string; entityId?: string }>) {
  const { me } = useFirm();
  const on = useFlag('firm.registrations');
  if (!on || !can(me, 'job.read')) return null;
  return <Registrations clientId={props.clientId} entityId={props.entityId ?? ''} />;
}
