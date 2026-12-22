/**
 * The questionnaire of a firm's private client (AF57): her own filing case for the firm (`firmId`, `firmClientId`),
 * answered in the portal and read by the firm under the firm grant she gave (contracts/openapi/bff-firm.yaml). Shapes
 * and pure helpers only; no answer value is ever logged.
 */
import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

export type QuestionnaireProgress = Schemas['QuestionnaireProgress'];
export type QuestionnaireReview = Schemas['QuestionnaireReview'];
type QuestionnaireSection = Schemas['QuestionnaireSection'];
type QuestionnaireAnswer = Schemas['QuestionnaireAnswer'];
type QuestionnaireLocalText = Schemas['QuestionnaireLocalText'];

/** The flag that gates every questionnaire route of the BFF (flags/registry.yaml, `client: true`). */
export const QUESTIONNAIRE_FLAG = 'portal.questionnaire';

/** The problem code when she has no case for the firm yet (the client then shows the first screen). */
export const NOT_STARTED = 'questionnaire_not_started';

/** The problem code on the firm side when there is no live grant or no case. */
export const NOT_FOUND = 'questionnaire_not_found';

/** A question type the review shows without a label when the rule pack could not be read. */
const UNKNOWN_TYPE = 'UNKNOWN';

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;

/** The fields of a case the questionnaire reads (filing `Case`). */
export interface FirmCase {
  id: string;
  taxYear: number;
  status: string;
  version: number;
  currency: string | null;
  country: string | null;
}

function caseOf(row: Row): FirmCase | undefined {
  const { id, taxYear, status, version } = row;
  if (typeof id !== 'string' || typeof taxYear !== 'number') return undefined;
  if (typeof status !== 'string' || typeof version !== 'number') return undefined;
  const jurisdiction = isRow(row.jurisdiction) ? row.jurisdiction : {};
  const country = row.country ?? jurisdiction.country;
  return {
    id,
    taxYear,
    status,
    version,
    currency: typeof row.currency === 'string' ? row.currency : null,
    country: typeof country === 'string' ? country : null,
  };
}

/**
 * Her case for this firm and client group from filing's case list: the one of `year`, or the newest year when none is
 * named. Abandoned cases and cases of another firm or client group are left out.
 */
export function firmCaseOf(
  cases: unknown,
  target: { firmId: string; clientId: string; year?: number | undefined },
): FirmCase | undefined {
  if (!Array.isArray(cases)) return undefined;
  const found = cases
    .filter(isRow)
    .filter((c) => c.firmId === target.firmId && c.firmClientId === target.clientId)
    .filter((c) => c.status !== 'abandoned')
    .map(caseOf)
    .filter((c): c is FirmCase => c !== undefined)
    .filter((c) => target.year === undefined || c.taxYear === target.year)
    .sort((a, b) => b.taxYear - a.taxYear);
  return found[0];
}

/** The accounts (token `sub`) of the client group's portal contacts, from practice's portal-access page. */
export function accountsOf(page: unknown): string[] {
  if (!isRow(page) || !Array.isArray(page.items)) return [];
  const accounts = new Set<string>();
  for (const item of page.items) {
    const data = isRow(item) && isRow(item.data) ? item.data : {};
    if (typeof data.accountId === 'string') accounts.add(data.accountId);
  }
  return [...accounts];
}

/**
 * The live firm grants (`granteeKind firm` of this firm, `active`, not ended at `now`) that one of `accounts` gave,
 * from identity's `held` list, newest first. Only such a grant lets the firm read her answers.
 */
export function liveFirmGrants(
  delegations: unknown,
  target: { firmId: string; accounts: string[]; now: number },
): string[] {
  const held = isRow(delegations) && Array.isArray(delegations.held) ? delegations.held : [];
  return held
    .filter(isRow)
    .filter((g) => g.granteeKind === 'firm' && g.firmId === target.firmId)
    .filter((g) => g.status === 'active' && typeof g.clientUserId === 'string')
    .filter((g) => target.accounts.includes(g.clientUserId as string))
    .filter((g) => typeof g.expiresAt === 'string' && Date.parse(g.expiresAt) > target.now)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((g) => String(g.id));
}

/** filing's progress with the case's id, year, status and version: the portal and firm progress answer. */
export function progressOf(found: FirmCase, progress: Row): QuestionnaireProgress {
  return {
    caseId: found.id,
    taxYear: found.taxYear,
    status: found.status,
    version: found.version,
    blocks: Array.isArray(progress.blocks)
      ? (progress.blocks as QuestionnaireProgress['blocks'])
      : [],
    answered: typeof progress.answered === 'number' ? progress.answered : 0,
    total: typeof progress.total === 'number' ? progress.total : 0,
    complete: progress.complete === true,
    submittedAt: typeof progress.submittedAt === 'string' ? progress.submittedAt : null,
    locked: progress.locked === true,
    lockReason: (progress.lockReason ?? null) as QuestionnaireProgress['lockReason'],
  };
}

interface PackQuestion {
  key: string;
  block: string;
  type: string;
  text: QuestionnaireLocalText | null;
  options: { value: string; label: QuestionnaireLocalText }[];
}

function questionOf(row: Row): PackQuestion | undefined {
  if (typeof row.key !== 'string' || typeof row.block !== 'string') return undefined;
  const options = Array.isArray(row.options) ? row.options.filter(isRow) : [];
  return {
    key: row.key,
    block: row.block,
    type: typeof row.type === 'string' ? row.type : UNKNOWN_TYPE,
    text: isRow(row.text) ? (row.text as QuestionnaireLocalText) : null,
    options: options
      .filter((o) => typeof o.value === 'string' && isRow(o.label))
      .map((o) => ({ value: o.value as string, label: o.label as QuestionnaireLocalText })),
  };
}

/** The labels of the chosen options of a SINGLE or MULTI answer, in pack order; null for any other type. */
function choicesOf(question: PackQuestion, value: unknown): QuestionnaireLocalText[] | null {
  if (question.type !== 'SINGLE' && question.type !== 'MULTI') return null;
  const chosen = new Set((Array.isArray(value) ? value : [value]).map(String));
  return question.options.filter((o) => chosen.has(o.value)).map((o) => o.label);
}

function answerOf(question: PackQuestion, value: unknown): QuestionnaireAnswer {
  return {
    key: question.key,
    type: question.type,
    text: question.text,
    value,
    choices: choicesOf(question, value),
  };
}

/** Without the pack: the stored answers in key order, in one section without a title. */
function sectionsWithoutPack(
  progress: QuestionnaireProgress,
  answers: Row,
): QuestionnaireSection[] {
  const keys = Object.keys(answers).sort((a, b) => a.localeCompare(b));
  if (keys.length === 0) return [];
  const state = progress.complete ? 'done' : 'current';
  return [
    {
      key: 'answers',
      title: null,
      state,
      answers: keys.map((key) => ({
        key,
        type: UNKNOWN_TYPE,
        text: null,
        value: answers[key],
        choices: null,
      })),
    },
  ];
}

/**
 * Her answers by section: the progress's blocks in order, each with the stored answers of its questions in pack order.
 * An answer to a question the pack no longer has is left out. With no pack (`pack` undefined), one untitled section.
 */
export function reviewOf(
  found: FirmCase,
  progress: QuestionnaireProgress,
  answers: unknown,
  pack: unknown,
): QuestionnaireReview {
  const stored = isRow(answers) ? answers : {};
  const questions = isRow(pack) && Array.isArray(pack.questions) ? pack.questions : undefined;
  if (!questions) {
    return { progress, currency: found.currency, sections: sectionsWithoutPack(progress, stored) };
  }
  const parsed = questions
    .filter(isRow)
    .map(questionOf)
    .filter((q): q is PackQuestion => q !== undefined);
  const sections = progress.blocks.map((block) => ({
    key: block.key,
    title: block.title ?? null,
    state: block.state,
    answers: parsed
      .filter((q) => q.block === block.key && Object.hasOwn(stored, q.key))
      .map((q) => answerOf(q, stored[q.key])),
  }));
  return { progress, currency: found.currency, sections };
}
