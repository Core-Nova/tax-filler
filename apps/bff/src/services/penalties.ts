import { localTextOf } from './localText.js';
import type { LocalText } from '../models/finish.js';

/**
 * The penalty view (AF42): the deadlines of a tax year's rule pack with the fine of each rule. tax-engine's answer
 * holds `deadlines` (each names its fine by key) and `penalties`; amounts the pack does not know are `null` and the
 * rules marked `verify` are not checked against the primary source. Nothing here makes up an amount.
 */
type Row = Record<string, unknown>;

export interface PenaltyRule {
  ruleKey: string;
  /** The pack's LocalText (language tag to text, CY19), passed as it is. */
  title: LocalText | null;
  period: string;
  due: string;
  legalRef: string | null;
  verify: boolean;
  penalty: {
    key: string;
    legalRef: string | null;
    min: string | null;
    max: string | null;
    repeatMax: string | null;
    /** The basis of late-payment interest (ДОПК чл. 175), when the pack has one. */
    interest?: string;
    verify: boolean;
  } | null;
}

export interface PenaltyView {
  taxYear: number | null;
  currency: string | null;
  rules: PenaltyRule[];
}

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

function titleOf(value: unknown): PenaltyRule['title'] {
  return localTextOf(value);
}

function penaltyOf(row: Row | undefined): PenaltyRule['penalty'] {
  if (!row) return null;
  return {
    key: text(row.key) ?? '',
    legalRef: text(row.legalRef),
    min: text(row.min),
    max: text(row.max),
    repeatMax: text(row.repeatMax),
    ...(text(row.interest) ? { interest: text(row.interest) as string } : {}),
    verify: row.verify !== false,
  };
}

/** One rule per deadline of the pack (one row per rule key and period), the fine joined by its key. */
export function penaltyView(body: unknown): PenaltyView {
  const pack = isRow(body) ? body : {};
  const penalties = new Map<string, Row>();
  for (const p of Array.isArray(pack.penalties) ? pack.penalties : []) {
    if (isRow(p) && typeof p.key === 'string') penalties.set(p.key, p);
  }
  const rules: PenaltyRule[] = [];
  for (const d of Array.isArray(pack.deadlines) ? pack.deadlines : []) {
    if (!isRow(d) || typeof d.ruleKey !== 'string') continue;
    const key = typeof d.penalty === 'string' ? d.penalty : undefined;
    rules.push({
      ruleKey: d.ruleKey,
      title: titleOf(d.title),
      period: text(d.period) ?? '',
      due: text(d.due) ?? '',
      legalRef: text(d.legalRef),
      verify: d.verify !== false,
      penalty: key ? penaltyOf(penalties.get(key)) : null,
    });
  }
  return {
    taxYear: typeof pack.taxYear === 'number' ? pack.taxYear : null,
    currency: text(pack.currency),
    rules,
  };
}
