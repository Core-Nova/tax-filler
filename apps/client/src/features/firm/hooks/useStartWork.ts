import type { StartedWork } from '@taxfiller/api-types';
import { useState } from 'react';
import { toApiError } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import { sofiaDay } from '../../../i18n/dates';
import { useAuth, useI18n } from '../../../providers';
import { serviceCatalogueCalls } from '../api/serviceCatalogueQueries';
import {
  type StartForm,
  type StartableWork,
  startBody,
  startErrorKey,
  startProblem,
} from '../model/startWork';

interface Attempt {
  form: StartForm;
  work: StartableWork | undefined;
  key: string;
}

/**
 * The start of one-off work: the form, its first problem and the call. Each content of the form has its own idempotency
 * key: sending the same form twice makes one job, a changed form is a new start. [preset] is the template of the service
 * the person came with; it counts until they choose another.
 */
export function useStartWork(initial: Pick<StartForm, 'clientId' | 'entityId'>, preset: string) {
  const { api } = useAuth();
  const { lang } = useI18n();
  const [typed, setTyped] = useState<StartForm>(() => ({
    ...initial,
    templateId: '',
    date: sofiaDay(new Date()),
    send: false,
  }));
  const form = { ...typed, templateId: typed.templateId || preset };
  const [key, setKey] = useState<string>(newIdempotencyKey);
  const [shown, setShown] = useState(false);
  const start = useApiMutation<StartedWork, Attempt>({
    mutationFn: (a) =>
      serviceCatalogueCalls(api, lang).start(a.form.templateId, startBody(a.form, a.work), a.key),
    invalidates: (_, a) => [queryKeys.jobRequests.ofClient(a.form.clientId)],
  });
  const error = start.isError ? toApiError(start.error) : null;
  return {
    form,
    set: (patch: Partial<StartForm>) => {
      setTyped((current) => ({ ...current, ...patch }));
      setKey(newIdempotencyKey());
    },
    problem: shown ? startProblem(form) : null,
    submit: (work: StartableWork | undefined) => {
      setShown(true);
      if (startProblem(form) === null) start.mutate({ form, work, key });
    },
    starting: start.isPending,
    started: start.data,
    error: error ? startErrorKey(error.status, error.code) : null,
    again: () => {
      start.reset();
      setShown(false);
      setKey(newIdempotencyKey());
    },
  };
}
