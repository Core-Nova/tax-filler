import type { RegistrationType } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useDirectory } from '../hooks/useDirectory';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import {
  CHANNELS,
  type Channel,
  type RegistrationForm as FormState,
  formProblem,
  registrationBody,
} from '../model/registrations';
import { titleOf } from '../model/rows';
import { Caption, ChoiceRow, patchOf } from './FileParts';
import type { ListContext } from './RecordSections';
import { KindFacts } from './RegistrationParts';

type Problem = ReturnType<typeof formProblem>;

interface PartProps {
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  problem: Problem;
}

function ProblemLine({ problem, field }: Readonly<{ problem: Problem; field: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (problem !== field) return null;
  return (
    <Text
      variant="caption"
      color={colors.error}
      accessibilityRole="alert"
      testID={`regs-problem-${field}`}
    >
      {copyOf(`firm.regs.problem.${field}`)}
    </Text>
  );
}

function KindChoice({
  types,
  form,
  set,
  problem,
}: Readonly<PartProps & { types: RegistrationType[] }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <>
      {(['registration', 'certificate'] as const).map((group) => (
        <View key={group} style={{ gap: space.sm }}>
          <Caption text={copyOf(`firm.regs.group.${group}`)} />
          <ChoiceRow
            id="regs-new-kind"
            choices={types
              .filter((t) => t.group === group)
              .map((t) => ({ value: t.key, label: localText(t.name, lang) }))}
            value={form.kind}
            onChange={(kind) => {
              set({ kind });
            }}
          />
        </View>
      ))}
      <ProblemLine problem={problem} field="kind" />
    </>
  );
}

/** Whose registration it is; the client is given when the form is on a client's page. */
function Subject({
  form,
  set,
  problem,
  type,
  fixedClient,
}: Readonly<PartProps & { type: RegistrationType; fixedClient: boolean }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const directory = useDirectory();
  const list = useRecords(
    'entities',
    { client: form.clientId || 'none', limit: 100 },
    form.clientId,
  );
  const entities = form.clientId ? itemsOfLoad(list.state) : [];
  return (
    <>
      {fixedClient ? null : (
        <>
          <Caption text={copyOf('firm.regs.client')} />
          <ChoiceRow
            id="regs-new-client"
            choices={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
            value={form.clientId}
            onChange={(clientId) => {
              set({ clientId, entityId: '' });
            }}
          />
        </>
      )}
      <ProblemLine problem={problem} field="client" />
      {type.newEntity ? (
        <Text color={colors.textSecondary} testID="regs-new-entity-later">
          {copyOf('firm.regs.entity.later')}
        </Text>
      ) : (
        <>
          <Caption text={copyOf('firm.regs.entity')} />
          <ChoiceRow
            id="regs-new-entity"
            choices={entities.map((e) => ({ value: e.id, label: titleOf(e) }))}
            value={form.entityId}
            onChange={(entityId) => {
              set({ entityId });
            }}
          />
          <ProblemLine problem={problem} field="entity" />
        </>
      )}
    </>
  );
}

function Details({ form, set, problem, type }: Readonly<PartProps & { type: RegistrationType }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <>
      <Field
        testID="regs-new-event"
        label={localText(type.event, lang)}
        hint={copyOf('firm.regs.event.hint')}
        value={form.eventDate}
        autoCapitalize="none"
        onChangeText={(eventDate) => {
          set({ eventDate: eventDate.trim() });
        }}
        {...(problem === 'eventDate' ? { error: copyOf('firm.regs.problem.day') } : {})}
      />
      <Caption text={copyOf('firm.regs.channel')} />
      <ChoiceRow
        id="regs-new-channel"
        choices={CHANNELS.map((c) => ({ value: c, label: copyOf(`firm.regs.channel.${c}`) }))}
        value={form.channel}
        onChange={(channel) => {
          set({ channel: channel as Channel });
        }}
      />
      <Field
        testID="regs-new-note"
        label={copyOf('firm.regs.note')}
        multiline
        value={form.note}
        onChangeText={(note) => {
          set({ note });
        }}
      />
    </>
  );
}

/** A new registration or certificate: its kind with what it needs, for whom, from which day and how it is filed. */
export function RegistrationForm({
  types,
  ctx,
  clientId = '',
  onDone,
}: Readonly<{
  types: RegistrationType[];
  ctx: ListContext;
  clientId?: string;
  onDone: () => void;
}>) {
  const copyOf = useCopy();
  const [form, setForm] = useState<FormState>({
    kind: '',
    clientId,
    entityId: '',
    eventDate: '',
    channel: 'electronic',
    note: '',
  });
  const [shown, setShown] = useState(false);
  const type = types.find((t) => t.key === form.kind);
  const problem = shown ? formProblem(form, type) : null;
  const parts = { form, set: patchOf(setForm), problem };
  return (
    <View style={{ gap: space.md }} testID="regs-form">
      <KindChoice types={types} {...parts} />
      {type ? (
        <>
          <KindFacts type={type} channel={form.channel} withDocuments />
          <Subject type={type} fixedClient={clientId !== ''} {...parts} />
          <Details type={type} {...parts} />
        </>
      ) : null}
      <PrimaryButton
        testID="regs-create"
        label={copyOf('firm.regs.create')}
        loading={ctx.busy}
        onPress={() => {
          setShown(true);
          if (formProblem(form, type) !== null) return;
          void ctx.writes.create(registrationBody(form)).then((made) => {
            if (made) onDone();
          });
        }}
      />
    </View>
  );
}
