import type {
  FirmAppliedTemplate,
  FirmRenderedTemplate,
  FirmTemplate,
  FirmTemplateEdit,
  FirmTemplateFields,
  FirmTemplateInput,
  FirmTemplateList,
  FirmTemplatePreviewInput,
  FirmTemplateUseInput,
  FirmTemplateUses,
} from '@taxfiller/api-types';
import { queryOptions } from '@tanstack/react-query';
import type { Api } from '../../../api/client';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';

/** The part of `Api` the templates library uses; tests pass a fake. */
export type Requester = Pick<Api, 'request'>;

const BASE = '/api/firm/v1/template-library';
const READ = { retries: 0 } as const;

/** `GET /api/firm/v1/template-library`: the templates of a kind and status ('' for any). */
export const templateListQuery = (api: Requester, kind: string, status: string) =>
  queryOptions({
    queryKey: queryKeys.templateLibrary.list(kind, status),
    queryFn: () => {
      const query = new URLSearchParams();
      if (kind) query.set('kind', kind);
      if (status) query.set('status', status);
      const suffix = query.size > 0 ? `?${query}` : '';
      return api.request<FirmTemplateList>('GET', `${BASE}${suffix}`, undefined, READ);
    },
    staleTime: STALE_MS.list,
  });

/** One template with all its versions. */
export const templateQuery = (api: Requester, id: string) =>
  queryOptions({
    queryKey: queryKeys.templateLibrary.detail(id),
    queryFn: () => api.request<FirmTemplate>('GET', `${BASE}/${id}`, undefined, READ),
    staleTime: STALE_MS.live,
  });

/** The fields a template may use: fixed by the service, so asked rarely. */
export const templateFieldsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.templateLibrary.fields(),
    queryFn: () => api.request<FirmTemplateFields>('GET', `${BASE}/fields`, undefined, READ),
    staleTime: STALE_MS.reference,
  });

/** The template versions a job or request was made from. */
export const templateUsesQuery = (api: Requester, target: string) =>
  queryOptions({
    queryKey: queryKeys.templateLibrary.uses(target),
    queryFn: () =>
      api.request<FirmTemplateUses>('GET', `${BASE}/uses?target=${target}`, undefined, READ),
    staleTime: STALE_MS.live,
  });

/** The changes; each answers the new state, the hooks decide which queries to ask again. */
export const templateCalls = (api: Requester) => ({
  create: (body: FirmTemplateInput) => api.request<FirmTemplate>('POST', BASE, body),
  edit: (id: string, version: number, body: FirmTemplateEdit) =>
    api.request<FirmTemplate>('PUT', `${BASE}/${id}`, body, { ifMatch: `"${version}"` }),
  archive: (id: string) => api.request<FirmTemplate>('POST', `${BASE}/${id}/archive`),
  restore: (id: string) => api.request<FirmTemplate>('POST', `${BASE}/${id}/restore`),
  seed: () => api.request<FirmTemplateList>('POST', `${BASE}/seed`),
  preview: (body: FirmTemplatePreviewInput) =>
    api.request<FirmRenderedTemplate>('POST', `${BASE}/preview`, body),
  render: (jobId: string, templateId: string, body: FirmTemplateUseInput) =>
    api.request<FirmRenderedTemplate>(
      'POST',
      `/api/firm/v1/jobs/${jobId}/templates/${templateId}/render`,
      body,
    ),
  apply: (jobId: string, templateId: string, body: FirmTemplateUseInput) =>
    api.request<FirmAppliedTemplate>(
      'POST',
      `/api/firm/v1/jobs/${jobId}/templates/${templateId}/apply`,
      body,
    ),
  draftMail: (jobId: string, templateId: string, body: FirmTemplateUseInput & { to: string[] }) =>
    api.request<{ id: string }>(
      'POST',
      `/api/firm/v1/jobs/${jobId}/templates/${templateId}/draft-mail`,
      body,
    ),
});
