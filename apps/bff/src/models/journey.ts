/**
 * The individual client's journey (AF59): the stepper of her return with a firm, the one thing to do first and a line on
 * what the firm is doing. Pure helpers over what the services answered; a step whose service is not built yet (or whose
 * flag is off) is `unavailable`, never guessed.
 */
import type { PortalTodo } from './portal.js';
import type { QuestionnaireProgress } from './questionnaire.js';
import type { Language } from './records.js';

/** The flags this module reads through the flag client (flags/registry.yaml, `client: true`). */
export const JOURNEY_FLAG = 'portal.journey';
export const NOTICES_FLAG = 'portal.notices_page';

type StepKey = 'questionnaire' | 'documents' | 'signatures' | 'return' | 'payment';
type StepState = 'todo' | 'current' | 'done' | 'waiting' | 'unavailable';

export interface JourneyStep {
  key: StepKey;
  state: StepState;
}

type FirmDoingKey = 'reviewing_answers' | 'awaiting_approval' | 'filing' | 'filed';

export interface JourneyView {
  clientId: string;
  /** The tax year of her questionnaire; null before she starts it. */
  taxYear: number | null;
  steps: JourneyStep[];
  first?: PortalTodo;
  waiting: PortalTodo[];
  /** What the firm is doing now, read from her case; null when nothing says. */
  firmDoing: { key: FirmDoingKey; text: string } | null;
  /** The parts that did not answer (`questionnaire`, `signatures`, `documents`, `return`). */
  partial?: string[];
}

/** Her questionnaire as the journey sees it: off (flag or service), not started, or its progress. */
export type QuestionnaireState =
  | { kind: 'unavailable' }
  | { kind: 'not_started' }
  | { kind: 'progress'; progress: QuestionnaireProgress };

/** What is out for her signature, and whether anything was signed already. */
export interface SignatureState {
  /** `unavailable`: neither proposals nor powers of attorney could be read. */
  available: boolean;
  /** Proposals sent to her (`sent`, `viewed`) and powers of attorney out for signature (`signing`). */
  open: PortalTodo[];
  signed: boolean;
}

type Copy = Record<Language, string>;

const TODO_TITLES: Record<'questionnaire' | 'poa' | 'sign', Copy> = {
  questionnaire: { bg: 'Попълнете въпросника', en: 'Fill in the questionnaire' },
  poa: { bg: 'Одобрете пълномощното', en: 'Approve the power of attorney' },
  sign: { bg: 'Подпишете офертата', en: 'Sign the fee proposal' },
};

const FIRM_DOING: Record<FirmDoingKey, Copy> = {
  reviewing_answers: {
    bg: 'Фирмата преглежда отговорите ти',
    en: 'The firm is reviewing your answers',
  },
  awaiting_approval: {
    bg: 'Декларацията чака твоето одобрение',
    en: 'Your return is waiting for your approval',
  },
  filing: { bg: 'Фирмата подава декларацията', en: 'The firm is filing your return' },
  filed: { bg: 'Декларацията е подадена', en: 'Your return has been filed' },
};

function todoTitle(kind: 'questionnaire' | 'poa' | 'sign', language: Language): string {
  return TODO_TITLES[kind][language];
}

function questionnaireStep(state: QuestionnaireState): StepState {
  if (state.kind === 'unavailable') return 'unavailable';
  if (state.kind === 'not_started') return 'todo';
  const { progress } = state;
  if (progress.locked || progress.submittedAt !== null) return 'done';
  return 'current';
}

function signaturesStep(state: SignatureState): StepState {
  if (!state.available) return 'unavailable';
  if (state.open.length > 0) return 'current';
  return state.signed ? 'done' : 'waiting';
}

/**
 * The five steps in order. Documents, the return and the payment come from work-service's return request and job and
 * the return summary (AF58, AF60); each is `unavailable` while its flag is off or its service cannot say.
 */
export function stepsOf(
  questionnaire: QuestionnaireState,
  signatures: SignatureState,
  later: { documents: StepState; ret: StepState; payment: StepState } = {
    documents: 'unavailable',
    ret: 'unavailable',
    payment: 'unavailable',
  },
): JourneyStep[] {
  return [
    { key: 'questionnaire', state: questionnaireStep(questionnaire) },
    { key: 'documents', state: later.documents },
    { key: 'signatures', state: signaturesStep(signatures) },
    { key: 'return', state: later.ret },
    { key: 'payment', state: later.payment },
  ];
}

/** The questionnaire to-do: while it is not started or not sent to the firm, and not locked. */
export function questionnaireTodos(
  state: QuestionnaireState,
  clientId: string,
  language: Language,
): PortalTodo[] {
  const open =
    state.kind === 'not_started' ||
    (state.kind === 'progress' && !state.progress.locked && state.progress.submittedAt === null);
  if (!open) return [];
  const id = state.kind === 'progress' ? state.progress.caseId : clientId;
  return [{ kind: 'questionnaire', id, title: todoTitle('questionnaire', language) }];
}

/** What the firm is doing, from her case: sent to the firm, then the return's own steps. */
export function firmDoingOf(
  state: QuestionnaireState,
  language: Language,
): JourneyView['firmDoing'] {
  if (state.kind !== 'progress') return null;
  const { progress } = state;
  const key = firmDoingKey(progress);
  return key ? { key, text: FIRM_DOING[key][language] } : null;
}

function firmDoingKey(progress: QuestionnaireProgress): FirmDoingKey | undefined {
  if (progress.lockReason === 'filed') return 'filed';
  if (progress.lockReason === 'approved') return 'filing';
  if (progress.lockReason === 'sent_for_approval') return 'awaiting_approval';
  return progress.submittedAt === null ? undefined : 'reviewing_answers';
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const itemsOf = (body: unknown): Row[] =>
  isRow(body) && Array.isArray(body.items) ? body.items.filter(isRow) : [];

/** Proposals sent to her and not answered (`sent`, `viewed`) as `sign` to-dos; `signed` when one was signed. */
export function proposalTodos(
  body: unknown,
  language: Language,
): { open: PortalTodo[]; signed: boolean } {
  const items = itemsOf(body);
  const open = items
    .filter((p) => typeof p.id === 'string' && (p.status === 'sent' || p.status === 'viewed'))
    .map((p): PortalTodo => {
      const todo: PortalTodo = {
        kind: 'sign',
        id: p.id as string,
        title:
          typeof p.title === 'string' && p.title !== '' ? p.title : todoTitle('sign', language),
      };
      if (typeof p.validUntil === 'string') todo.due = p.validUntil;
      return todo;
    });
  return { open, signed: items.some((p) => p.status === 'signed') };
}

/**
 * Powers of attorney out to her and not approved (`signing`, no approval) as `poa` to-dos; `signed` counts an approved
 * one (V45: the approval leaves it `signing`), and a signature the firm recorded.
 */
export function poaTodos(
  body: unknown,
  language: Language,
): { open: PortalTodo[]; signed: boolean } {
  const items = itemsOf(body);
  const open = items
    .filter((p) => typeof p.id === 'string' && p.status === 'signing' && !isRow(p.approval))
    .map((p): PortalTodo => ({
      kind: 'poa',
      id: p.id as string,
      title: todoTitle('poa', language),
    }));
  const signed = items.some(
    (p) =>
      p.status === 'signed' ||
      p.status === 'active' ||
      p.status === 'renewing' ||
      (p.status === 'signing' && isRow(p.approval)),
  );
  return { open, signed };
}
