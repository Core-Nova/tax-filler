import type { RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import type { MemberName } from '../model/jobReview';
import type { ClientName } from '../hooks/useDirectory';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import {
  type JobForm,
  type TaskForm,
  emptyJob,
  emptyTask,
  jobBody,
  jobProblem,
  taskBody,
  taskProblem,
} from '../model/quickCreate';
import { titleOf } from '../model/rows';
import { Caption, type Choice, ChoiceRow, patchOf } from './FileParts';

type Create = (body: Record<string, unknown>) => Promise<boolean>;

/** The people of the firm with the member first (a task or job is most often one's own). */
function peopleChoices(people: MemberName[], memberId: string, meLabel: string): Choice[] {
  const others = people
    .filter((p) => p.id !== memberId)
    .map((p) => ({ value: p.id, label: p.name }));
  return [{ value: memberId, label: meLabel }, ...others];
}

/** The services of the catalogue still offered, by key. */
export function serviceChoicesOf(services: RecordEnvelope[]): Choice[] {
  return services
    .filter((s) => s.status.key !== 'retired')
    .map((s) => ({ value: (s.data as { key?: string }).key ?? '', label: titleOf(s) }))
    .filter((c) => c.value !== '');
}

/**
 * A new task (demo `FLOW.task`): what needs doing, the client (none makes it firm work), who does it, by when and how
 * urgent. The assignee sees it under Today → My tasks.
 */
export function NewTaskForm({
  people,
  clients,
  busy,
  onCreate,
}: Readonly<{
  people: MemberName[];
  clients: ClientName[];
  busy: boolean;
  onCreate: Create;
}>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const [form, setForm] = useState<TaskForm>(() => emptyTask(me.memberId));
  const [shown, setShown] = useState(false);
  const set = patchOf(setForm);
  const problem = shown ? taskProblem(form) : null;
  return (
    <View style={{ gap: space.sm }} testID="task-form">
      <Field
        testID="task-title"
        label={copyOf('firm.qc.task.title')}
        value={form.title}
        onChangeText={(title) => {
          set({ title });
        }}
        maxLength={200}
        {...(problem === 'title' ? { error: copyOf('firm.qc.task.titleMissing') } : {})}
      />
      <Caption text={copyOf('firm.qc.client')} />
      <ChoiceRow
        id="task-client"
        choices={clients.map((c) => ({ value: c.id, label: c.name }))}
        value={form.clientId}
        onChange={(clientId) => {
          set({ clientId });
        }}
        none={copyOf('firm.qc.task.noClient')}
      />
      <Caption text={copyOf('firm.qc.assignee')} />
      <ChoiceRow
        id="task-assignee"
        choices={peopleChoices(people, me.memberId, copyOf('firm.qc.me'))}
        value={form.assigneeId}
        onChange={(assigneeId) => {
          set({ assigneeId });
        }}
      />
      <Field
        testID="task-due"
        label={copyOf('firm.qc.due')}
        hint={copyOf('firm.qc.dueHint')}
        value={form.due}
        onChangeText={(due) => {
          set({ due: due.trim() });
        }}
        autoCapitalize="none"
        {...(problem === 'due' ? { error: copyOf('firm.qc.dueInvalid') } : {})}
      />
      <Caption text={copyOf('firm.qc.task.priority')} />
      <ChoiceRow
        id="task-priority"
        choices={(['normal', 'urgent'] as const).map((p) => ({
          value: p,
          label: copyOf(`firm.qc.task.priority.${p}`),
        }))}
        value={form.priority}
        onChange={(priority) => {
          set({ priority: priority as TaskForm['priority'] });
        }}
      />
      <Field
        testID="task-note"
        label={copyOf('firm.qc.task.note')}
        value={form.note}
        onChangeText={(note) => {
          set({ note });
        }}
        maxLength={2000}
        multiline
      />
      <PrimaryButton
        testID="task-create"
        label={copyOf('firm.qc.task.create')}
        loading={busy}
        onPress={() => {
          setShown(true);
          if (taskProblem(form)) return;
          void onCreate(taskBody(form));
        }}
      />
    </View>
  );
}

/** The client, company or person and kind of work of a new job; the companies are read for the client picked. */
function JobTarget({
  form,
  clients,
  services,
  problem,
  set,
}: Readonly<{
  form: JobForm;
  clients: ClientName[];
  services: Choice[];
  problem: ReturnType<typeof jobProblem>;
  set: (patch: Partial<JobForm>) => void;
}>) {
  const copyOf = useCopy();
  const entities = useRecords(
    'entities',
    { limit: 100, ...(form.clientId ? { client: form.clientId } : {}) },
    form.clientId,
  );
  const entityChoices = form.clientId
    ? itemsOfLoad(entities.state).map((e) => ({ value: e.id, label: titleOf(e) }))
    : [];
  return (
    <>
      <Caption text={copyOf('firm.qc.client')} />
      <ChoiceRow
        id="job-client"
        choices={clients.map((c) => ({ value: c.id, label: c.name }))}
        value={form.clientId}
        onChange={(clientId) => {
          set({ clientId, entityId: '' });
        }}
      />
      {problem === 'client' ? <Caption text={copyOf('firm.qc.job.clientMissing')} /> : null}
      <Caption text={copyOf('firm.qc.job.entity')} />
      <ChoiceRow
        id="job-entity"
        choices={entityChoices}
        value={form.entityId}
        onChange={(entityId) => {
          set({ entityId });
        }}
      />
      {problem === 'entity' ? <Caption text={copyOf('firm.qc.job.entityMissing')} /> : null}
      <Caption text={copyOf('firm.qc.job.service')} />
      <ChoiceRow
        id="job-service"
        choices={services}
        value={form.serviceKey}
        onChange={(serviceKey) => {
          set({ serviceKey });
        }}
      />
      {problem === 'service' ? <Caption text={copyOf('firm.qc.job.serviceMissing')} /> : null}
    </>
  );
}

/** A new one-off job (demo `FLOW.job`): it starts in the pipeline's first column. */
export function NewJobForm({
  people,
  clients,
  busy,
  onCreate,
}: Readonly<{
  people: MemberName[];
  clients: ClientName[];
  busy: boolean;
  onCreate: Create;
}>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const services = useRecords('services', { limit: 100 });
  const [form, setForm] = useState<JobForm>(() => emptyJob(me.memberId));
  const [shown, setShown] = useState(false);
  const set = patchOf(setForm);
  const problem = shown ? jobProblem(form) : null;
  return (
    <View style={{ gap: space.sm }} testID="job-form">
      <JobTarget
        form={form}
        clients={clients}
        services={serviceChoicesOf(itemsOfLoad(services.state))}
        problem={problem}
        set={set}
      />
      <Field
        testID="job-title"
        label={copyOf('firm.qc.job.title')}
        value={form.title}
        onChangeText={(title) => {
          set({ title });
        }}
        maxLength={200}
        {...(problem === 'title' ? { error: copyOf('firm.qc.job.titleMissing') } : {})}
      />
      <Field
        testID="job-period"
        label={copyOf('firm.qc.job.period')}
        hint={copyOf('firm.qc.job.periodHint')}
        value={form.period}
        onChangeText={(period) => {
          set({ period: period.trim() });
        }}
        autoCapitalize="characters"
        {...(problem === 'period' ? { error: copyOf('firm.qc.job.periodInvalid') } : {})}
      />
      <Field
        testID="job-due"
        label={copyOf('firm.qc.due')}
        hint={copyOf('firm.qc.dueHint')}
        value={form.due}
        onChangeText={(due) => {
          set({ due: due.trim() });
        }}
        autoCapitalize="none"
        {...(problem === 'due' ? { error: copyOf('firm.qc.dueInvalid') } : {})}
      />
      <Caption text={copyOf('firm.qc.job.preparer')} />
      <ChoiceRow
        id="job-preparer"
        choices={peopleChoices(people, me.memberId, copyOf('firm.qc.me'))}
        value={form.preparerId}
        onChange={(preparerId) => {
          set({ preparerId });
        }}
      />
      <PrimaryButton
        testID="job-create"
        label={copyOf('firm.qc.job.create')}
        loading={busy}
        onPress={() => {
          setShown(true);
          if (jobProblem(form)) return;
          void onCreate(jobBody(form));
        }}
      />
    </View>
  );
}
