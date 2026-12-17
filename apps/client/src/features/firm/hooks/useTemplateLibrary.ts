import type {
  FirmTemplate,
  FirmTemplateEdit,
  FirmTemplateInput,
  FirmTemplatePreviewInput,
  FirmTemplateUseInput,
} from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import {
  templateCalls,
  templateFieldsQuery,
  templateListQuery,
  templateQuery,
  templateUsesQuery,
} from '../api/templateLibraryQueries';

/** The templates of a kind and status ('' for any); `enabled` false (a closed picker) asks nothing. */
export function useTemplateList(kind: string, status: string, enabled = true) {
  const { api } = useAuth();
  return useQuery({ ...templateListQuery(api, kind, status), enabled });
}

export function useTemplate(id: string | null) {
  const { api } = useAuth();
  return useQuery({ ...templateQuery(api, id ?? ''), enabled: id !== null });
}

export function useTemplateFields() {
  const { api } = useAuth();
  return useQuery(templateFieldsQuery(api));
}

export function useTemplateUses(target: string) {
  const { api } = useAuth();
  return useQuery(templateUsesQuery(api, target));
}

/** After a change of one template: every list and that template's own read. */
function refreshed(saved: FirmTemplate) {
  return [queryKeys.templateLibrary.all, queryKeys.templateLibrary.detail(saved.id)];
}

/** The changes to the library; each asks the lists again, the one that changes a template its own read too. */
export function useTemplateChanges() {
  const { api } = useAuth();
  const calls = templateCalls(api);
  const all = [queryKeys.templateLibrary.all];
  return {
    create: useApiMutation({
      mutationFn: (body: FirmTemplateInput) => calls.create(body),
      invalidates: all,
    }),
    edit: useApiMutation({
      mutationFn: (v: { id: string; version: number; body: FirmTemplateEdit }) =>
        calls.edit(v.id, v.version, v.body),
      invalidates: refreshed,
    }),
    archive: useApiMutation({
      mutationFn: (id: string) => calls.archive(id),
      invalidates: refreshed,
    }),
    restore: useApiMutation({
      mutationFn: (id: string) => calls.restore(id),
      invalidates: refreshed,
    }),
    seed: useApiMutation({ mutationFn: () => calls.seed(), invalidates: all }),
  };
}

/**
 * Using a template on a job: render (a preview, nothing made), apply (tasks, checklist steps or a request), and a draft
 * e-mail from a message. What was applied is asked again by the job's screens through their own live refresh; the
 * uses of the job are ours.
 */
export function useTemplateUse(jobId: string) {
  const { api } = useAuth();
  const calls = templateCalls(api);
  return {
    render: useApiMutation({
      mutationFn: (v: { templateId: string; body: FirmTemplateUseInput }) =>
        calls.render(jobId, v.templateId, v.body),
    }),
    apply: useApiMutation({
      mutationFn: (v: { templateId: string; body: FirmTemplateUseInput }) =>
        calls.apply(jobId, v.templateId, v.body),
      invalidates: [queryKeys.templateLibrary.uses(jobId)],
    }),
    draftMail: useApiMutation({
      mutationFn: (v: { templateId: string; body: FirmTemplateUseInput & { to: string[] } }) =>
        calls.draftMail(jobId, v.templateId, v.body),
    }),
  };
}

/**
 * The live preview of a draft: asks the service to fill it, a moment after the last change (the service's engine is the
 * only one, so the preview shows what a save and a use will give). A refused draft keeps the last good preview.
 */
export function useTemplatePreview(draft: FirmTemplatePreviewInput | null, delayMs = 400) {
  const { api } = useAuth();
  const calls = templateCalls(api);
  const preview = useApiMutation({
    mutationFn: (body: FirmTemplatePreviewInput) => calls.preview(body),
  });
  const key = draft ? JSON.stringify(draft) : '';
  const [error, setError] = useState<string>();
  const send = preview.mutate;
  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(() => {
      setError(undefined);
      send(draft, { onError: (e) => setError(errorCodeOf(e)) });
    }, delayMs);
    return () => clearTimeout(timer);
    // the key stands for the draft: a new object with the same content does not ask again
  }, [key, delayMs, send]);
  return { rendered: preview.data, error, busy: preview.isPending };
}
