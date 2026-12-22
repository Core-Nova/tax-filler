import type { FirmMe, RecordEnvelope } from '@taxfiller/api-types';
import { can } from './more';
import { validDay } from './reports';

/**
 * The create flows the palette, the N shortcut and the buttons on Today and Pipelines open in a dialog (demo
 * `FLOW.task`, `FLOW.job`, `FLOW.enq`, the proposal builder): which ones a member may start and the bodies they send.
 */
const CREATE_FLOWS = ['task', 'job', 'client', 'proposal'] as const;
export type CreateFlow = (typeof CREATE_FLOWS)[number];

/** The permission each flow's create call needs (the services check it again). */
const FLOW_PERMISSION: Record<CreateFlow, string> = {
  task: 'job.write',
  job: 'job.write',
  client: 'client.write',
  proposal: 'proposal.write',
};

/** Whether the member's roles allow starting the flow; a token without a permission list leaves it to the services. */
export function canCreate(me: FirmMe, flow: CreateFlow): boolean {
  return can(me, FLOW_PERMISSION[flow]);
}

export interface TaskForm {
  title: string;
  clientId: string;
  assigneeId: string;
  due: string;
  priority: 'normal' | 'urgent';
  note: string;
}

export const emptyTask = (assigneeId: string): TaskForm => ({
  title: '',
  clientId: '',
  assigneeId,
  due: '',
  priority: 'normal',
  note: '',
});

type TaskProblem = 'title' | 'due' | null;

export function taskProblem(f: TaskForm): TaskProblem {
  if (f.title.trim() === '') return 'title';
  return f.due === '' || validDay(f.due) ? null : 'due';
}

/** `TaskData` of a task made by hand: no client makes it firm work. */
export function taskBody(f: TaskForm): Record<string, unknown> {
  return {
    title: f.title.trim().slice(0, 200),
    source: 'manual',
    priority: f.priority,
    ...(f.clientId ? { clientId: f.clientId } : {}),
    ...(f.assigneeId ? { assigneeId: f.assigneeId } : {}),
    ...(f.due ? { due: f.due } : {}),
    ...(f.note.trim() ? { note: f.note.trim().slice(0, 2000) } : {}),
  };
}

export interface JobForm {
  clientId: string;
  entityId: string;
  serviceKey: string;
  title: string;
  period: string;
  due: string;
  preparerId: string;
}

export const emptyJob = (preparerId: string): JobForm => ({
  clientId: '',
  entityId: '',
  serviceKey: '',
  title: '',
  period: '',
  due: '',
  preparerId,
});

type JobProblem = 'client' | 'entity' | 'service' | 'title' | 'period' | 'due' | null;

const PERIOD = /^\d{4}(-(0[1-9]|1[0-2]|Q[1-4]|W[0-5]\d))?$/;

export function jobProblem(f: JobForm): JobProblem {
  if (!f.clientId) return 'client';
  if (!f.entityId) return 'entity';
  if (!f.serviceKey) return 'service';
  if (f.title.trim() === '') return 'title';
  if (f.period !== '' && !PERIOD.test(f.period)) return 'period';
  return f.due === '' || validDay(f.due) ? null : 'due';
}

/** `JobData` of a one-off job: it starts in the pipeline's first column. */
export function jobBody(f: JobForm): Record<string, unknown> {
  return {
    clientId: f.clientId,
    entityId: f.entityId,
    serviceKey: f.serviceKey,
    title: f.title.trim().slice(0, 200),
    ...(f.period ? { period: f.period } : {}),
    ...(f.due ? { due: f.due } : {}),
    ...(f.preparerId ? { preparerId: f.preparerId } : {}),
  };
}

const OPEN_TASK = ['open', 'in_progress'];

const dueOf = (t: RecordEnvelope) => (t.data as { due?: string }).due ?? '9999-12-31';

/** My tasks still to do, those due first (by date), then those with no due date. */
export function openTasks(tasks: RecordEnvelope[]): RecordEnvelope[] {
  return tasks
    .filter((t) => OPEN_TASK.includes(t.status.key))
    .sort((a, b) => dueOf(a).localeCompare(dueOf(b)));
}

/** A task's due date and priority for its row. */
export function taskFacts(task: RecordEnvelope): {
  due: string | null;
  urgent: boolean;
  clientId: string | null;
} {
  const data = task.data as { due?: string; priority?: string; clientId?: string };
  return {
    due: data.due ?? null,
    urgent: data.priority === 'urgent',
    clientId: data.clientId ?? null,
  };
}
