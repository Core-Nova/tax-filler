export type FlagType = 'boolean' | 'variant';
export type FlagValue = boolean | string;

/** A flag as written in flags/registry.yaml. */
export interface FlagDefinition {
  key: string;
  description: string;
  owner: string;
  type: FlagType;
  default: FlagValue;
  client: boolean;
  removeBy: string;
  variants: string[];
}

/**
 * Targeting for one flag in one environment. A subject matches when `everyone` is set, when it is in
 * `allowList`, when one of its roles is in `roles`, or when its bucket is below `percentage`.
 */
export interface FlagRule {
  everyone: boolean;
  percentage: number | null;
  allowList: string[];
  roles: string[];
  /** Variant flags only: the value a matching subject gets. */
  variant: string | null;
}

/** Who is asking. A null subject is an anonymous caller: only `everyone` can match it. */
export interface EvalContext {
  subject: string | null;
  roles: string[];
}

/** A flag with its override for the snapshot's environment, if any. */
export interface FlagState {
  definition: FlagDefinition;
  rule: FlagRule | null;
}

/** What a reader holds: every registry flag, its override and the store revision. */
export interface FlagSnapshot {
  environment: string;
  revision: number;
  flags: FlagState[];
}
