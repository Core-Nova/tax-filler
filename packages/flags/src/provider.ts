import {
  ErrorCode,
  type EvaluationContext,
  type JsonValue,
  type Provider,
  type ResolutionDetails,
  StandardResolutionReasons,
} from '@openfeature/server-sdk';
import { evaluate } from './evaluate.js';
import type { EvalContext, FlagType, FlagValue } from './model.js';
import type { FlagSnapshotStore } from './snapshot.js';

function toContext(context: EvaluationContext): EvalContext {
  const roles = context['roles'];
  return {
    subject: context.targetingKey ? context.targetingKey : null,
    roles: Array.isArray(roles) ? roles.filter((r): r is string => typeof r === 'string') : [],
  };
}

function failure<T>(value: T, code: ErrorCode, message: string): ResolutionDetails<T> {
  return {
    value,
    reason: StandardResolutionReasons.ERROR,
    errorCode: code,
    errorMessage: message,
  };
}

/**
 * The OpenFeature server provider over the local snapshot. The targeting key is the subject id and the
 * context attribute `roles` (a list of strings) carries the roles. Evaluation is local and pure.
 */
export class TaxfillerFlagProvider implements Provider {
  readonly metadata = { name: 'taxfiller-flags' } as const;
  readonly runsOn = 'server';

  constructor(private readonly store: FlagSnapshotStore) {}

  resolveBooleanEvaluation(
    flagKey: string,
    defaultValue: boolean,
    context: EvaluationContext,
  ): Promise<ResolutionDetails<boolean>> {
    return Promise.resolve(this.resolve<boolean>(flagKey, 'boolean', defaultValue, context));
  }

  resolveStringEvaluation(
    flagKey: string,
    defaultValue: string,
    context: EvaluationContext,
  ): Promise<ResolutionDetails<string>> {
    return Promise.resolve(this.resolve<string>(flagKey, 'variant', defaultValue, context));
  }

  resolveNumberEvaluation(
    _flagKey: string,
    defaultValue: number,
  ): Promise<ResolutionDetails<number>> {
    return Promise.resolve(
      failure(defaultValue, ErrorCode.TYPE_MISMATCH, 'only boolean and string flags exist'),
    );
  }

  resolveObjectEvaluation<T extends JsonValue>(
    _flagKey: string,
    defaultValue: T,
  ): Promise<ResolutionDetails<T>> {
    return Promise.resolve(
      failure(defaultValue, ErrorCode.TYPE_MISMATCH, 'only boolean and string flags exist'),
    );
  }

  private resolve<T extends FlagValue>(
    flagKey: string,
    type: FlagType,
    defaultValue: T,
    context: EvaluationContext,
  ): ResolutionDetails<T> {
    const state = this.store.current().flags.find((f) => f.definition.key === flagKey);
    if (!state) return failure(defaultValue, ErrorCode.FLAG_NOT_FOUND, 'no such flag');
    if (state.definition.type !== type) {
      return failure(
        defaultValue,
        ErrorCode.TYPE_MISMATCH,
        `flag is a ${state.definition.type} flag`,
      );
    }
    const value = evaluate(state.definition, state.rule, toContext(context));
    return {
      value: value as T,
      variant: String(value),
      reason:
        state.rule === null
          ? StandardResolutionReasons.DEFAULT
          : StandardResolutionReasons.TARGETING_MATCH,
    };
  }
}
