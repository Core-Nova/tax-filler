import type { AmlFileData, RecordEnvelope } from '@taxfiller/api-types';
import { addDays } from '../../../i18n/dates';

/** The checks of an AML file in the order of the demo; `partner` is added for a high rating. */
export const AML_CHECKS = ['id', 'reg', 'ubo', 'funds', 'pep', 'rating'] as const;
export type AmlCheckKey = (typeof AML_CHECKS)[number];

export interface CheckRow {
  key: string;
  done: boolean;
  evidenceDate: string | undefined;
}

export interface AmlRow {
  id: string;
  version: number;
  clientId: string | undefined;
  rating: 'low' | 'medium' | 'high' | undefined;
  reasons: string[];
  checks: CheckRow[];
  /** Checks still to do (the partner check is not the preparer's to set). */
  missing: string[];
  owners: { id: string; name: string; share: string }[];
  /** Beneficial owners' shares added up, as a percentage string. */
  shareTotal: string;
  answered: boolean;
  nextReview: string | undefined;
  statusKey: string;
  statusLabel: string;
  locked: boolean;
  record: RecordEnvelope;
}

const LOCKED = ['submitted', 'approved', 'rejected'];

/** A row of the AML list: rating, checks, owners and what is missing before it can go to approval. */
export function amlRow(record: RecordEnvelope): AmlRow {
  const d = record.data as Partial<AmlFileData> & {
    owners?: { id: string; name?: string; sharePercent?: string; supersededAt?: string }[];
  };
  const byKey = new Map((d.checks ?? []).map((c) => [c.key, c]));
  const keys: string[] = d.rating === 'high' ? [...AML_CHECKS, 'partner'] : [...AML_CHECKS];
  const checks = keys.map((key) => ({
    key,
    done: byKey.get(key as never)?.done === true,
    evidenceDate: byKey.get(key as never)?.evidenceDate,
  }));
  // an owner taken off a file that was submitted stays on it, superseded: it no longer counts here
  const current = (d.owners ?? []).filter((o) => o.supersededAt === undefined);
  const owners = current.map((o) => ({
    id: o.id,
    name: o.name ?? o.id.slice(0, 8),
    share: o.sharePercent ?? '',
  }));
  const shareTotal = owners.reduce((sum, o) => sum + (Number(o.share) || 0), 0);
  return {
    id: record.id,
    version: record.version,
    clientId: d.clientId,
    rating: d.rating,
    reasons: d.ratingReasons ?? [],
    checks,
    missing: checks.filter((c) => !c.done && c.key !== 'partner').map((c) => c.key),
    owners,
    shareTotal: shareTotal.toFixed(2),
    answered: Boolean(d.answers),
    nextReview: d.nextReview,
    statusKey: record.status.key,
    statusLabel: record.status.label ?? record.status.key,
    locked: LOCKED.includes(record.status.key),
    record,
  };
}

/** The register extract is older than six months (the service refuses it too, `[verify]`). */
export function extractTooOld(evidenceDate: string, today: string): boolean {
  return evidenceDate < addDays(today, -183);
}

export interface AnswersForm {
  country: string;
  cash: 'yes' | 'no';
  pep: 'yes' | 'no';
  owners: 'simple' | 'complex';
}

export const ANSWERS_START: AnswersForm = {
  country: 'BG',
  cash: 'no',
  pep: 'no',
  owners: 'simple',
};

export function answersProblem(form: AnswersForm): 'country' | null {
  return /^[A-Z]{2}$/.test(form.country.trim().toUpperCase()) ? null : 'country';
}

export function answersBody(form: AnswersForm) {
  return { ...form, country: form.country.trim().toUpperCase() };
}

export interface OwnerForm {
  name: string;
  share: string;
  country: string;
}

export function ownerProblem(form: OwnerForm): 'name' | 'share' | 'country' | null {
  if (form.name.trim() === '') return 'name';
  const share = Number(form.share.replace(',', '.'));
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(form.share.trim()) || share <= 0 || share > 100)
    return 'share';
  return form.country.trim() !== '' && !/^[A-Za-z]{2}$/.test(form.country.trim())
    ? 'country'
    : null;
}

export function ownerBody(form: OwnerForm) {
  const share = Number(form.share.replace(',', '.')).toFixed(2);
  return {
    name: form.name.trim(),
    sharePercent: share,
    control: 'shares' as const,
    ...(form.country.trim() ? { country: form.country.trim().toUpperCase() } : {}),
  };
}

/** The line a problem of an AML call gets: partner-only, too-old extract, locked, or the generic ones. */
export function amlProblemKey(p: { status: number; code?: string | undefined }): string {
  if (p.code === 'partner_only') return 'firm.aml.partnerOnly';
  if (p.code === 'reviewer_must_differ') return 'firm.aml.reviewerDiffers';
  if (p.code === 'extract_too_old') return 'firm.aml.extractOld';
  if (p.status === 409 || p.status === 428) return 'firm.eng.conflict';
  if (p.status === 403) return 'firm.guard.forbidden';
  return p.status === 400 || p.status === 422 ? 'firm.eng.invalid' : 'firm.guard.failed';
}

export interface IntakeRow {
  id: string;
  clientId: string | undefined;
  templateKey: string;
  answered: number;
  sentAt: string | undefined;
  submittedAt: string | undefined;
  statusLabel: string;
  record: RecordEnvelope;
}

export function intakeRow(record: RecordEnvelope): IntakeRow {
  const d = record.data as {
    clientId?: string;
    templateKey?: string;
    sentAt?: string | null;
    submittedAt?: string | null;
    answers?: { answer?: unknown }[];
  };
  return {
    id: record.id,
    clientId: d.clientId,
    templateKey: d.templateKey ?? '',
    answered: (d.answers ?? []).filter((a) => a.answer !== null && a.answer !== undefined).length,
    sentAt: d.sentAt ?? undefined,
    submittedAt: d.submittedAt ?? undefined,
    statusLabel: record.status.label ?? record.status.key,
    record,
  };
}

export function intakeProblem(form: {
  clientId: string;
  templateKey: string;
}): 'client' | 'template' | null {
  if (!form.clientId) return 'client';
  return /^[a-z][a-z0-9_]{1,39}$/.test(form.templateKey.trim()) ? null : 'template';
}

export function intakeBody(form: { clientId: string; templateKey: string }) {
  return { clientId: form.clientId, templateKey: form.templateKey.trim() };
}
