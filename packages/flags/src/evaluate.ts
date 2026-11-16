import { createHash } from 'node:crypto';
import type { EvalContext, FlagDefinition, FlagRule, FlagValue } from './model.js';

const BUCKETS = 100;

/**
 * The stable rollout bucket (0 to 99) of a subject for a flag: first four bytes of
 * sha256("flagKey:subject") as an unsigned big-endian number, modulo 100. Same as libs/flags.
 */
export function bucket(flagKey: string, subject: string): number {
  const digest = createHash('sha256').update(`${flagKey}:${subject}`, 'utf8').digest();
  return digest.readUInt32BE(0) % BUCKETS;
}

function inRollout(flagKey: string, percentage: number | null, subject: string | null): boolean {
  return percentage !== null && subject !== null && bucket(flagKey, subject) < percentage;
}

/** Does the subject match the rule (everyone, allow list, role or percentage)? */
export function matches(flagKey: string, rule: FlagRule, context: EvalContext): boolean {
  return (
    rule.everyone ||
    (context.subject !== null && rule.allowList.includes(context.subject)) ||
    context.roles.some((role) => rule.roles.includes(role)) ||
    inRollout(flagKey, rule.percentage, context.subject)
  );
}

/**
 * Pure flag evaluation, ported from libs/flags (`FlagEvaluator`); flags/test-vectors.json is run
 * against both. No rule: the registry default. With a rule, a boolean flag is on when the subject
 * matches and off otherwise; a variant flag gives the rule's variant when the subject matches and the
 * default otherwise.
 */
export function evaluate(
  definition: FlagDefinition,
  rule: FlagRule | null,
  context: EvalContext,
): FlagValue {
  if (rule === null) return definition.default;
  const matched = matches(definition.key, rule, context);
  if (definition.type === 'boolean') return matched;
  return matched ? (rule.variant ?? definition.default) : definition.default;
}
