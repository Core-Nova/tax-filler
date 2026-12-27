import type { StartedWork } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useDirectory } from '../hooks/useDirectory';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import { useStartWork } from '../hooks/useStartWork';
import { titleOf } from '../model/rows';
import { type RequestedDocument, type StartableWork, startableWork } from '../model/startWork';
import { Caption, ChoiceRow, Section } from './FileParts';
import { FirmFrame, PartialNote } from './FirmParts';

type Flow = ReturnType<typeof useStartWork>;

/** The documents the client would be asked for, one line each; an optional one says so. */
export function DocumentLines({ documents }: Readonly<{ documents: RequestedDocument[] }>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View accessibilityRole="list" style={{ gap: space.xs }}>
      {documents.map((doc) => (
        <View key={doc.title} accessibilityRole="listitem">
          <Text>
            {doc.required ? doc.title : `${doc.title} · ${copyOf('firm.doclist.optional')}`}
          </Text>
          {doc.note ? (
            <Text variant="caption" color={colors.textSecondary}>
              {doc.note}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function ProblemLine({ problem, field }: Readonly<{ problem: string | null; field: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (problem !== field) return null;
  return (
    <Text
      variant="caption"
      color={colors.error}
      accessibilityRole="alert"
      testID={`start-problem-${field}`}
    >
      {copyOf(`firm.start.error.${field}`)}
    </Text>
  );
}

/** The client group and its company or person. */
function Target({ flow }: Readonly<{ flow: Flow }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const directory = useDirectory();
  const { form, set, problem } = flow;
  const entities = useRecords(
    'entities',
    { client: form.clientId || 'none', limit: 100 },
    form.clientId,
  );
  const choices = form.clientId ? itemsOfLoad(entities.state) : [];
  const none = form.clientId !== '' && entities.state.status === 'ready' && choices.length === 0;
  return (
    <>
      <Caption text={copyOf('firm.start.client')} />
      <ChoiceRow
        id="start-client"
        choices={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
        value={form.clientId}
        onChange={(clientId) => {
          set({ clientId, entityId: '' });
        }}
      />
      <ProblemLine problem={problem} field="client" />
      {form.clientId ? <Caption text={copyOf('firm.start.entity')} /> : null}
      <ChoiceRow
        id="start-entity"
        choices={choices.map((e) => ({ value: e.id, label: titleOf(e) }))}
        value={form.entityId}
        onChange={(entityId) => {
          set({ entityId });
        }}
      />
      {none ? <Text color={colors.textSecondary}>{copyOf('firm.start.noEntities')}</Text> : null}
      <ProblemLine problem={problem} field="entity" />
    </>
  );
}

/** What the client would be asked for and the choice to send it now; the choice says that it writes to the client. */
function Documents({ flow, work }: Readonly<{ flow: Flow; work: StartableWork }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (work.documents.length === 0) {
    return (
      <Text color={colors.textSecondary} testID="start-no-documents">
        {copyOf('firm.start.documents.none')}
      </Text>
    );
  }
  return (
    <View style={{ gap: space.sm }} testID="start-documents">
      <Caption text={copyOf('firm.start.documents')} />
      <DocumentLines documents={work.documents} />
      <ChoiceRow
        id="start-send"
        choices={[
          { value: 'later', label: copyOf('firm.start.send.later') },
          { value: 'now', label: copyOf('firm.start.send.now') },
        ]}
        value={flow.form.send ? 'now' : 'later'}
        onChange={(value) => {
          flow.set({ send: value === 'now' });
        }}
      />
      {flow.form.send ? (
        <Text color={colors.warning} testID="start-send-warning">
          {copyOf('firm.start.send.warning')}
        </Text>
      ) : null}
    </View>
  );
}

function StartForm({ flow, works }: Readonly<{ flow: Flow; works: StartableWork[] }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { form, set, problem } = flow;
  const work = works.find((w) => w.id === form.templateId);
  const sends = form.send && work !== undefined && work.documents.length > 0;
  return (
    <Section id="start-form" title={copyOf('firm.start.what')} note={copyOf('firm.start.note')}>
      <ChoiceRow
        id="start-work"
        choices={works.map((w) => ({ value: w.id, label: w.name }))}
        value={form.templateId}
        onChange={(templateId) => {
          set({ templateId, send: false });
        }}
      />
      <ProblemLine problem={problem} field="template" />
      <Target flow={flow} />
      <Field
        testID="start-date"
        label={copyOf(`firm.start.date.${work?.recurrence === 'event' ? 'event' : 'once'}`)}
        hint={copyOf('firm.start.dateHint')}
        value={form.date}
        autoCapitalize="none"
        onChangeText={(date) => {
          set({ date: date.trim() });
        }}
        {...(problem === 'date' ? { error: copyOf('firm.start.error.date') } : {})}
      />
      {work ? <Documents flow={flow} work={work} /> : null}
      {flow.error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="start-error">
          {copyOf(flow.error)}
        </Text>
      ) : null}
      <PrimaryButton
        testID="start-submit"
        label={copyOf(sends ? 'firm.start.submitSend' : 'firm.start.submit')}
        loading={flow.starting}
        onPress={() => {
          flow.submit(work);
        }}
      />
    </Section>
  );
}

/** What was made: the job, where its date comes from and whether the client was written to. */
function Started({ started, onAgain }: Readonly<{ started: StartedWork; onAgain: () => void }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const openRecord = useOpenRecord();
  const due = started.due ? formatDate(started.due, lang) : '';
  return (
    <Section id="start-done" title={copyOf('firm.start.done')}>
      <View accessibilityRole="alert" style={{ gap: space.xs }}>
        <Text>{copyOf(`firm.start.done.${started.dueSource}`, { date: due })}</Text>
        {started.requestId ? <Text>{copyOf('firm.start.done.sent')}</Text> : null}
      </View>
      <PrimaryButton
        testID="start-open-job"
        label={copyOf('firm.start.openJob')}
        onPress={() => {
          openRecord('jobs', started.jobId);
        }}
      />
      <SecondaryButton
        testID="start-again"
        label={copyOf('firm.start.another')}
        onPress={onAgain}
      />
    </Section>
  );
}

/** No template to start: the way to the ready-made services. */
function NoWork() {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  return (
    <View style={{ gap: space.sm }} testID="start-none">
      <Text color={colors.textSecondary}>{copyOf('firm.start.noTemplates')}</Text>
      <SecondaryButton
        testID="start-to-catalogue"
        label={copyOf('firm.cat.title')}
        onPress={() => {
          router.push(toHref('/firm/service-catalogue'));
        }}
      />
    </View>
  );
}

/**
 * One-off work for a client (TX16, `/firm/start-work`): which work, for whom, from when, and whether the document list
 * goes to the client now. `client`, `entity` and `service` (a service key) are filled in from the page that led here.
 */
export function StartWorkScreen({
  client,
  entity,
  service,
}: Readonly<{ client: string; entity: string; service: string }>) {
  const copyOf = useCopy();
  const templates = useRecords('job-templates', { status: 'active', limit: 100 });
  const works = startableWork(itemsOfLoad(templates.state));
  const preset = works.find((w) => w.serviceKey === service)?.id ?? '';
  const flow = useStartWork({ clientId: client, entityId: entity }, preset);
  return (
    <FirmFrame title={copyOf('firm.start.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        {templates.state.status === 'error' ? (
          <PartialNote name="start-templates" onRetry={templates.reload} />
        ) : null}
        {templates.state.status === 'ready' && works.length === 0 ? <NoWork /> : null}
        {works.length > 0 && !flow.started ? <StartForm flow={flow} works={works} /> : null}
        {flow.started ? <Started started={flow.started} onAgain={flow.again} /> : null}
      </ScrollView>
    </FirmFrame>
  );
}
