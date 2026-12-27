import type { JobTemplateData, RecordEnvelope, StartWorkRequest } from '@taxfiller/api-types';
import { validDay } from './reports';
import { type Frequency, isOnDemand } from './serviceCatalogue';

export interface RequestedDocument {
  title: string;
  required: boolean;
  note: string;
}

/** The documents a job template asks from the client. */
export function documentsOf(template: RecordEnvelope | undefined): RequestedDocument[] {
  const items = (template?.data as Partial<JobTemplateData> | undefined)?.requestItems ?? [];
  return items.map((i) => ({
    title: i.title,
    required: i.required !== false,
    note: i.note ?? '',
  }));
}

/** Work a person can start: an active job template for work done once or after an event. */
export interface StartableWork {
  id: string;
  name: string;
  serviceKey: string;
  recurrence: Frequency;
  documents: RequestedDocument[];
}

const templateData = (template: RecordEnvelope): Partial<JobTemplateData> => template.data;

export function startableWork(templates: RecordEnvelope[]): StartableWork[] {
  return templates
    .filter((t) => t.status.key === 'active' && isOnDemand(templateData(t).recurrence))
    .map((t) => {
      const { name, serviceKey, recurrence } = templateData(t);
      return {
        id: t.id,
        name: name ?? '',
        serviceKey: serviceKey ?? '',
        recurrence: recurrence ?? 'once',
        documents: documentsOf(t),
      };
    });
}

export interface StartForm {
  templateId: string;
  clientId: string;
  entityId: string;
  date: string;
  /** Whether the document list goes to the client in the same step. Never on by itself: it contacts a person. */
  send: boolean;
}

export type StartProblem = 'template' | 'client' | 'entity' | 'date' | null;

/** The first thing the form still lacks, in the order the fields are shown. */
export function startProblem(form: StartForm): StartProblem {
  if (form.templateId === '') return 'template';
  if (form.clientId === '') return 'client';
  if (form.entityId === '') return 'entity';
  return form.date !== '' && validDay(form.date) ? null : 'date';
}

/** The body of the start; the list is asked for only when the work has one. */
export function startBody(form: StartForm, work: StartableWork | undefined): StartWorkRequest {
  const sends = form.send && (work?.documents.length ?? 0) > 0;
  return {
    clientId: form.clientId,
    entityId: form.entityId,
    date: form.date,
    ...(sends ? { sendRequest: true } : {}),
  };
}

const START_CODES = new Set(['not_on_demand', 'template_paused', 'duplicate']);

/** The copy key of a refused start. */
export function startErrorKey(status: number, code: string): string {
  if (START_CODES.has(code)) return `firm.start.error.${code}`;
  return status === 403 ? 'firm.start.error.forbidden' : 'firm.start.error.generic';
}

const LIST_CODES = new Set(['no_request_list', 'record_locked']);

/** The copy key of a refused document list; one that was already sent is the card's own state, not an error. */
export function listErrorKey(status: number, code: string): string {
  if (code === 'already_requested') return 'firm.doclist.already';
  if (LIST_CODES.has(code)) return `firm.doclist.error.${code}`;
  return status === 403 ? 'firm.doclist.error.forbidden' : 'firm.doclist.error.generic';
}

/** The request already made from the job's template, unless it was cancelled (then the list may go out again). */
export function sentListOf(
  requests: RecordEnvelope[],
  jobId: string,
  templateId: string,
): { sentOn: string | null } | null {
  const sent = requests.find((r) => {
    const data = r.data as { jobId?: string; templateId?: string };
    return data.jobId === jobId && data.templateId === templateId && r.status.key !== 'cancelled';
  });
  if (!sent) return null;
  const { sentOn } = sent.data as { sentOn?: string };
  return { sentOn: sentOn ?? null };
}

/** `/firm/start-work` with what is already known filled in. */
export function startWorkHref(known: {
  client?: string;
  entity?: string;
  service?: string;
}): string {
  const query = new URLSearchParams(
    Object.entries(known).filter((pair): pair is [string, string] => Boolean(pair[1])),
  ).toString();
  return query ? `/firm/start-work?${query}` : '/firm/start-work';
}
