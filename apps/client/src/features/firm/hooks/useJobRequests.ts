import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import { useAuth, useI18n } from '../../../providers';
import { clientRequestsQuery, jobRequestCalls } from '../api/jobRequestsQueries';
import {
  bodyOf,
  emptyLine,
  emptyRequest,
  type LineForm,
  monthOf,
  problemOf,
  type RequestForm,
  requestsOfJob,
} from '../model/jobRequests';
import { useLiveRefresh } from './FirmLive';

type Job = { id: string; clientId: string; entityId?: string; period?: unknown };

/**
 * AF09, under a job: its document requests with per-line status, the form that sends a new one and the nudge. [line]
 * is the last outcome as a copy key (`firm.jobreq.sent`, `firm.jobreq.nudged`, `firm.jobreq.error.<code>`). The cards
 * ask again when the stream says a request or the job changed.
 */
export function useJobRequests(job: Job) {
  const { api } = useAuth();
  const { lang } = useI18n();
  const calls = jobRequestCalls(api, lang);
  const list = useQuery(clientRequestsQuery(api, job.clientId, lang));
  useLiveRefresh(() => void list.refetch(), ['request']);
  const [form, setForm] = useState<RequestForm | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const key = useRef<string>(newIdempotencyKey());
  const month = monthOf(job.period);
  const refresh = [queryKeys.jobRequests.ofClient(job.clientId)];
  const send = useApiMutation({
    mutationFn: (f: RequestForm) => calls.create(bodyOf(f, job), key.current),
    invalidates: refresh,
    onSuccess: () => {
      key.current = newIdempotencyKey();
      setForm(null);
      setLine('firm.jobreq.sent');
    },
    onError: (e) => setLine(`firm.jobreq.error.${errorCodeOf(e) || 'generic'}`),
  });
  const nudge = useApiMutation({
    mutationFn: (id: string) => calls.remind(id),
    invalidates: refresh,
    onSuccess: () => setLine('firm.jobreq.nudged'),
    onError: (e) => setLine(`firm.jobreq.error.${errorCodeOf(e) || 'generic'}`),
  });
  const open = useCallback(() => {
    setLine(null);
    setForm(emptyRequest(month));
  }, [month]);
  const change = useCallback((index: number, patch: Partial<LineForm>) => {
    setForm(
      (f) => f && { ...f, lines: f.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) },
    );
  }, []);
  const submit = useCallback(() => {
    if (!form) return;
    const problem = problemOf(form);
    if (problem) return setLine(`firm.jobreq.error.${problem}`);
    setLine(null);
    send.mutate(form);
  }, [form, send]);
  return {
    requests: requestsOfJob(list.data?.items ?? [], job.id),
    loading: list.isPending,
    failed: list.isError,
    form,
    line,
    sending: send.isPending,
    nudging: nudge.isPending,
    open,
    close: useCallback(() => setForm(null), []),
    setTitle: useCallback((title: string) => setForm((f) => f && { ...f, title }), []),
    change,
    addLine: useCallback(
      () => setForm((f) => f && { ...f, lines: [...f.lines, emptyLine(month)] }),
      [month],
    ),
    removeLine: useCallback(
      (index: number) =>
        setForm((f) => f && { ...f, lines: f.lines.filter((_, i) => i !== index) }),
      [],
    ),
    submit,
    nudge: nudge.mutate,
    reload: () => void list.refetch(),
  };
}
