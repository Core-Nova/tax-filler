import type {
  AddServicesResult,
  CatalogueServiceDetail,
  DeadlineGeneration,
  RecordEnvelope,
  ServiceCatalogue,
  ServiceSuggestions,
  StartWorkRequest,
  StartedWork,
} from '@taxfiller/api-types';
import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import type { Requester } from './jobRequestsQueries';

const BASE = '/api/firm/v1';
const seg = encodeURIComponent;

const read = <T>(api: Requester, path: string) =>
  api.request<T>('GET', `${BASE}${path}`, undefined, { retries: 0 });

/** The ready-made services of the country, with the ones the firm has (404 while the flag is off for the firm). */
export const catalogueQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.serviceCatalogue.list(),
    queryFn: () => read<ServiceCatalogue>(api, '/service-catalogue'),
    staleTime: STALE_MS.list,
  });

/** One service: steps, documents, dates by name, roles. */
export const catalogueServiceQuery = (api: Requester, key: string) =>
  queryOptions({
    queryKey: queryKeys.serviceCatalogue.detail(key),
    queryFn: () => read<CatalogueServiceDetail>(api, `/service-catalogue/${seg(key)}`),
    staleTime: STALE_MS.reference,
  });

/** What a client could need, each with its reason. */
export const suggestionsQuery = (api: Requester, clientId: string) =>
  queryOptions({
    queryKey: queryKeys.serviceCatalogue.suggestions(clientId),
    queryFn: () => read<ServiceSuggestions>(api, `/clients/${seg(clientId)}/service-suggestions`),
    staleTime: STALE_MS.list,
  });

/** The job template a job was made from: its document list. */
export const jobTemplateQuery = (api: Requester, id: string) =>
  queryOptions({
    queryKey: queryKeys.serviceCatalogue.template(id),
    queryFn: () => read<RecordEnvelope>(api, `/job-templates/${seg(id)}`),
    staleTime: STALE_MS.list,
  });

export const serviceCatalogueCalls = (api: Requester, language: 'bg' | 'en') => ({
  /** Adds the services to the firm's catalogue and their job templates; safe to send again. */
  add: (keys: string[]) =>
    api.request<AddServicesResult>(
      'POST',
      `${BASE}/service-catalogue/add`,
      { keys, language },
      { language },
    ),
  /** Starts one-off work; `key` is one per attempt of the form, so a repeat makes no second job. */
  start: (templateId: string, body: StartWorkRequest, key: string) =>
    api.request<StartedWork>('POST', `${BASE}/job-templates/${seg(templateId)}/start`, body, {
      idempotencyKey: key,
      language,
    }),
  /** Sends the document list of a job's template to the client. */
  sendDocumentList: (jobId: string, due: string) =>
    api.request<RecordEnvelope>(
      'POST',
      `${BASE}/jobs/${seg(jobId)}/document-request`,
      due ? { due } : {},
      { language },
    ),
  /** Makes the sure deadlines of a year and answers with those a person decides on. */
  generateDeadlines: (year: number) =>
    api.request<DeadlineGeneration>(
      'POST',
      `${BASE}/deadlines/generate?year=${String(year)}`,
      undefined,
      { language },
    ),
  /** Keeps for the year that an open deadline does not apply, or takes that back. */
  decideDeadline: (body: {
    entityId: string;
    ruleKey: string;
    year: number;
    notApplicable: boolean;
  }) => api.request<unknown>('PUT', `${BASE}/deadlines/decisions`, body, { language }),
});
