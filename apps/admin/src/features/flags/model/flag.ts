import { ROLES, type RoleName } from '@taxfiller/authz';

export type FlagValue = boolean | string;

export interface FlagRule {
  everyone: boolean;
  percentage: number | null;
  allowList: string[];
  roles: string[];
  variant: string | null;
}

export interface FlagDefinition {
  key: string;
  description: string;
  owner: string;
  type: 'boolean' | 'variant';
  default: FlagValue;
  client: boolean;
  removeBy: string;
  variants: string[];
  rule: FlagRule | null;
}

/** One row of `GET /api/admin/flags`. */
export interface AdminFlag {
  flag: FlagDefinition;
  /** What an anonymous caller gets now. */
  effective: FlagValue;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface FlagChange {
  id: number;
  changedBy: string;
  changedAt: string;
  oldRule: FlagRule | null;
  newRule: FlagRule | null;
}

/** Roles a flag rule can target: every role of the catalogue. */
export const RULE_ROLES: readonly RoleName[] = Object.keys(ROLES) as RoleName[];

export const NO_RULE: FlagRule = {
  everyone: false,
  percentage: null,
  allowList: [],
  roles: [],
  variant: null,
};

/** True when the removal date has passed: the flag should leave the code, or the date move on purpose. */
export function isStale(removeBy: string, today: Date): boolean {
  return removeBy < today.toISOString().slice(0, 10);
}

/** One line for the table: who the rule lets in. */
export function ruleSummary(rule: FlagRule | null): string {
  if (!rule) return 'Default';
  if (rule.everyone) return 'Everyone';
  const parts: string[] = [];
  if (rule.percentage !== null) parts.push(`${rule.percentage}%`);
  if (rule.allowList.length > 0) parts.push(`${rule.allowList.length} on allow list`);
  if (rule.roles.length > 0) parts.push(`roles ${rule.roles.join(', ')}`);
  return parts.length > 0 ? parts.join(' · ') : 'Nobody';
}

function describeList(items: string[]): string {
  return items.length > 0 ? items.join(', ') : 'none';
}

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

/** The fields that differ between the current rule and the edited one, as readable text. */
export function diffRules(before: FlagRule | null, after: FlagRule): FieldChange[] {
  const old = before ?? NO_RULE;
  const rows: FieldChange[] = [
    { field: 'Everyone', from: old.everyone ? 'on' : 'off', to: after.everyone ? 'on' : 'off' },
    {
      field: 'Percentage',
      from: old.percentage === null ? 'none' : `${old.percentage}%`,
      to: after.percentage === null ? 'none' : `${after.percentage}%`,
    },
    { field: 'Allow list', from: describeList(old.allowList), to: describeList(after.allowList) },
    { field: 'Roles', from: describeList(old.roles), to: describeList(after.roles) },
    { field: 'Variant', from: old.variant ?? 'none', to: after.variant ?? 'none' },
  ];
  return rows.filter((row) => row.from !== row.to);
}

/** Splits the allow-list text box into subject ids: one per line or comma separated, no blanks, no duplicates. */
export function parseAllowList(text: string): string[] {
  const ids = text
    .split(/[\s,;]+/)
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  return [...new Set(ids)];
}
