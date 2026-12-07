/** What a field shows and how it is edited; the record's own `data` stays an open object. */
export type FieldKind = 'text' | 'date' | 'money' | 'number' | 'enum';

export interface FieldSpec {
  key: string;
  label: { bg: string; en: string };
  kind: FieldKind;
  /** The values of an `enum` field; without it the field is edited as text. */
  options?: { value: string; label: { bg: string; en: string } }[];
  /** Shown but never edited (ids, computed values). */
  readOnly?: boolean;
}

/** The part of a problem response the panel reads (a 409 `ConflictProblem` or a 428). */
export interface PanelProblem {
  status: number;
  code?: string | undefined;
  lockReason?: string | undefined;
  reason?: string | undefined;
  currentVersion?: number | undefined;
}

/** Result of a save or an action: the caller turns an HTTP answer into this. */
export type Outcome = { ok: true } | { ok: false; problem: PanelProblem };

export type Patch = Record<string, unknown>;
