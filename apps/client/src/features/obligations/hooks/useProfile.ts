import type { ObligationQuestion } from '@taxfiller/api-types';
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { type PackRef, obligationAnswersQuery } from '../api/obligationQueries';
import {
  type ProfileAnswer,
  type ProfileAnswers,
  askedQuestions,
  neighbour,
  openFollowUp,
  openQuestions,
  withAnswer,
} from '../model/profile';

/** The question on screen (the phone shows one at a time) or the result. `edit`: opened from the result, goes back to it. */
type ProfileView = { page: 'question'; key: string; edit: boolean } | { page: 'result' };

function firstView(questions: ObligationQuestion[], answers: ProfileAnswers): ProfileView {
  const [first] = questions;
  // answers of this session are still here: the person comes back to their result
  if (!first || Object.keys(answers).length > 0) return { page: 'result' };
  return { page: 'question', key: first.key, edit: false };
}

export interface Profile {
  answers: ProfileAnswers;
  asked: ObligationQuestion[];
  open: ObligationQuestion[];
  view: ProfileView;
  /** Keeps an answer; undefined takes it back. */
  setAnswer: (key: string, answer: ProfileAnswer | undefined) => void;
  /** To the next question, answered or not; back to the result when the question was opened from there. */
  goOn: (key: string) => void;
  /** To the question before, or back to the result; null at the first question, where the page is left. */
  goBack: (() => void) | null;
  /** Opens one question from the result; answering it comes back there. */
  openQuestion: (key: string) => void;
  /** Goes on with the profile at the first question still open. */
  resume: () => void;
  showResult: () => void;
  startOver: () => void;
}

const RESULT: ProfileView = { page: 'result' };

/** The answers as they are now: a press handler must not work with those of an earlier render. */
const answersNow = (queries: QueryClient, pack: PackRef): ProfileAnswers =>
  queries.getQueryData(obligationAnswersQuery(pack).queryKey) ?? {};

/** The person's way through the short profile. The answers are in memory only (`obligationAnswersQuery`). */
export function useProfile(pack: PackRef, questions: ObligationQuestion[]): Profile {
  const queries = useQueryClient();
  const { data: answers } = useQuery(obligationAnswersQuery(pack));
  const [view, setView] = useState<ProfileView>(() => firstView(questions, answers));
  const asked = useMemo(() => askedQuestions(questions, answers), [questions, answers]);
  const open = useMemo(() => openQuestions(questions, answers), [questions, answers]);

  const setAnswer = useCallback(
    (key: string, answer: ProfileAnswer | undefined) => {
      const next = withAnswer(answersNow(queries, pack), key, answer);
      queries.setQueryData(obligationAnswersQuery(pack).queryKey, next);
    },
    [queries, pack],
  );
  const goOn = useCallback(
    (key: string) => {
      const now = answersNow(queries, pack);
      setView((from) => viewAfter(from, questions, now, key));
    },
    [pack, queries, questions],
  );
  const openQuestion = useCallback((key: string) => {
    setView({ page: 'question', key, edit: true });
  }, []);
  const firstOpen = open[0]?.key;
  const resume = useCallback(() => {
    if (firstOpen) setView({ page: 'question', key: firstOpen, edit: false });
  }, [firstOpen]);
  const showResult = useCallback(() => {
    setView(RESULT);
  }, []);
  const startOver = useCallback(() => {
    queries.setQueryData(obligationAnswersQuery(pack).queryKey, {});
    setView(firstView(questions, {}));
  }, [pack, queries, questions]);

  return {
    answers,
    asked,
    open,
    view,
    setAnswer,
    goOn,
    goBack: backFrom(view, asked, setView),
    openQuestion,
    resume,
    showResult,
    startOver,
  };
}

function viewAfter(
  from: ProfileView,
  questions: ObligationQuestion[],
  answers: ProfileAnswers,
  key: string,
): ProfileView {
  const edit = from.page === 'question' && from.edit;
  const next = edit
    ? openFollowUp(questions, answers, key)
    : neighbour(askedQuestions(questions, answers), key, 1);
  return next === null ? RESULT : { page: 'question', key: next, edit };
}

/** Where Back leads: the result when the question was opened from it, else the question before. */
function backFrom(
  view: ProfileView,
  asked: ObligationQuestion[],
  setView: (view: ProfileView) => void,
): (() => void) | null {
  if (view.page === 'result') return null;
  if (view.edit) {
    return () => {
      setView(RESULT);
    };
  }
  const before = neighbour(asked, view.key, -1);
  if (before === null) return null;
  return () => {
    setView({ page: 'question', key: before, edit: false });
  };
}
