import { type FlagRule, NO_RULE, parseAllowList } from './flag';

/** The editor's working copy of a rule: text boxes and switches before they become a rule. */
export interface RuleDraft {
  everyone: boolean;
  usePercentage: boolean;
  percentage: number;
  allowText: string;
  roles: string[];
  variant: string;
}

export function toDraft(rule: FlagRule | null | undefined): RuleDraft {
  const source = rule ?? NO_RULE;
  return {
    everyone: source.everyone,
    usePercentage: source.percentage !== null,
    percentage: source.percentage ?? 0,
    allowText: source.allowList.join('\n'),
    roles: [...source.roles],
    variant: source.variant ?? '',
  };
}

/** Keeps the percentage a whole number from 0 to 100, whatever was typed. */
export function clampPercentage(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function toRule(draft: RuleDraft): FlagRule {
  return {
    everyone: draft.everyone,
    percentage: draft.usePercentage ? clampPercentage(draft.percentage) : null,
    allowList: parseAllowList(draft.allowText),
    roles: draft.roles,
    variant: draft.variant === '' ? null : draft.variant,
  };
}
