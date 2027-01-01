import type { Checklist, FirmComment, RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useI18n } from '../../../providers';
import { outcomeOf } from '../api/firmApi';
import {
  type MemberName,
  type ReviewAction,
  asksForFiling,
  asksForNote,
  filingInput,
  jobRef,
  mentionedIds,
  progress,
  sendBackInput,
  toggled,
} from '../model/jobReview';
import { sofiaDay } from '../../../i18n/dates';
import type { MoveForm } from '../model/moveForm';
import type { CallNotice } from '../model/callNotice';
import type { Outcome } from '../../records';
import { guardKey } from '../model/pipeline';
import { useFirm } from './FirmProvider';
import { useLiveRefresh } from './FirmLive';
import { useLoad } from '../../../api/query/useLoad';

export type Notice = CallNotice;

/** The checklist of a job: tick a step and save the whole list with the version read. */
export function useChecklist(jobId: string) {
  const { api } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.checklist(jobId), `${lang}:${jobId}`);
  const [current, setCurrent] = useState<Checklist | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    if (state.status === 'ready') setCurrent(state.data);
  }, [state]);

  const tick = useCallback(
    async (index: number) => {
      if (!current || busy) return;
      setBusy(true);
      setNotice(null);
      const before = current;
      setCurrent({ ...current, items: toggled(current.items, index) });
      try {
        const saved = await api.saveChecklist(jobId, toggled(before.items, index), before.version);
        setCurrent(saved);
      } catch (e) {
        setCurrent(before);
        const status = e instanceof ApiError ? e.status : 0;
        const code = e instanceof ApiError ? e.code : undefined;
        setNotice(guardKey({ status, ...(code ? { code } : {}) }));
      } finally {
        setBusy(false);
      }
    },
    [api, jobId, current, busy],
  );

  return {
    state,
    reload,
    checklist: current,
    tick,
    busy,
    notice,
    progress: current ? progress(current.items) : null,
  };
}

/** The comment thread of a job and the form that adds to it, with @mentions of colleagues. */
export function useComments(jobId: string, people: MemberName[], reference?: string) {
  const { api } = useFirm();
  const { lang } = useI18n();
  const ref = reference ?? jobRef(jobId);
  const { state, reload } = useLoad(() => api.comments(ref), `${lang}:${ref}`);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const send = useCallback(
    async (body: string): Promise<boolean> => {
      const text = body.trim();
      if (text === '' || busy) return false;
      setBusy(true);
      setNotice(null);
      const outcome = await outcomeOf(() => api.addComment(ref, text, mentionedIds(text, people)));
      setBusy(false);
      if (!outcome.ok) {
        setNotice(
          outcome.problem.code === 'mention_not_allowed'
            ? { key: 'firm.review.mentionRefused', reload: false }
            : { key: 'firm.review.commentFailed', reload: false },
        );
        return false;
      }
      reload();
      return true;
    },
    [api, ref, people, busy, reload],
  );

  const items: FirmComment[] = state.status === 'ready' ? state.data.items : [];
  return { state, reload, items, send, busy, notice };
}

/** A job's own live refresh: the record and, with it, the checklist and the thread. */
export function useJobLive(job: RecordEnvelope, refresh: () => void) {
  useLiveRefresh(refresh, ['job'], (event) => event.id === job.id);
}

const CLOSED: MoveForm = { open: null, note: '', nra: '', day: '', error: null };

type RunAction = (
  action: RecordAction,
  input: Record<string, string>,
  version: number,
) => Promise<Outcome>;

/**
 * The review moves of a job. Moves without input run at once; "send back" asks for a note first and "file" for the
 * NRA number and the date. A refusal (a 403 `reviewer_must_differ`, a 409) is shown with its own text.
 */
export function useReviewMoves(
  job: RecordEnvelope,
  run: RunAction,
  now: () => Date = () => new Date(),
) {
  const [form, setForm] = useState<MoveForm>(CLOSED);
  const [pending, setPending] = useState<ReviewAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const execute = useCallback(
    async (move: ReviewAction, input: Record<string, string>) => {
      setBusy(true);
      setNotice(null);
      const outcome = await run(move.action, input, job.version);
      setBusy(false);
      if (outcome.ok) {
        setForm(CLOSED);
        setPending(null);
      } else {
        setNotice(guardKey(outcome.problem));
      }
    },
    [run, job.version],
  );

  const start = useCallback(
    (move: ReviewAction) => {
      setNotice(null);
      if (!asksForNote(move.key) && !asksForFiling(move.key)) {
        void execute(move, {});
        return;
      }
      setPending(move);
      setForm({ ...CLOSED, open: move.key, day: sofiaDay(now()) });
    },
    [execute, now],
  );

  const confirm = useCallback(() => {
    if (!pending) return;
    if (asksForNote(pending.key)) {
      void execute(pending, sendBackInput(form.note));
      return;
    }
    const filing = filingInput(form.nra, form.day, now());
    if (!filing.ok) {
      setForm((f) => ({ ...f, error: filing.field }));
      return;
    }
    void execute(pending, filing.input);
  }, [pending, form, execute, now]);

  const change = useCallback(
    (patch: Partial<MoveForm>) => setForm((f) => ({ ...f, ...patch, error: null })),
    [],
  );
  const cancel = useCallback(() => {
    setForm(CLOSED);
    setPending(null);
    setNotice(null);
  }, []);

  return { form, busy, notice, start, confirm, change, cancel };
}
