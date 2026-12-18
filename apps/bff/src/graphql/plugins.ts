import {
  type DocumentNode,
  type ExecutionResult,
  NoSchemaIntrospectionCustomRule,
  getOperationAST,
} from 'graphql';
import type { Plugin } from 'graphql-yoga';
import { telemetry, type TraceSpan } from '../telemetry.js';
import { currentTrace, runWithTrace } from '../traceContext.js';
import type { GraphqlContext } from './guard.js';
import { costLimitRule, depthLimitRule, readOnlyRule } from './limits.js';
import type { GraphqlSettings } from './settings.js';

const OPERATION_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

/** The operation's own name for spans and logs; `anonymous` for none or anything that is not a plain name. */
export function operationNameOf(document: DocumentNode, requested?: string | null): string {
  const name = getOperationAST(document, requested ?? undefined)?.name?.value;
  return name && OPERATION_NAME.test(name) ? name : 'anonymous';
}

/** Read-only, depth and cost limits on every request; introspection refused unless the settings allow it. */
export function limitsPlugin(settings: GraphqlSettings): Plugin<GraphqlContext> {
  const rules = [
    readOnlyRule,
    depthLimitRule(settings.maxDepth),
    costLimitRule(settings.maxCost),
    ...(settings.introspection ? [] : [NoSchemaIntrospectionCustomRule]),
  ];
  return {
    onValidate: ({ addValidationRule }) => rules.forEach((rule) => addValidationRule(rule)),
  };
}

/** The `extensions.code` of each error, never its message or path (no data in logs). */
function errorCodes(result: unknown): string[] {
  const errors = (result as ExecutionResult | undefined)?.errors ?? [];
  return errors.map((e) => String(e.extensions?.code ?? 'internal'));
}

function finishOperation(
  ctx: Partial<GraphqlContext>,
  operation: string,
  span: TraceSpan | undefined,
  result: unknown,
): void {
  const codes = errorCodes(result);
  span?.end(codes.length > 0 ? { error: 'GraphQLError' } : {});
  // the root logger: the route's own logger is held at warn so the request URL (query string) is never written
  ctx.req?.server.log.info(
    { reqId: ctx.req.id, operation, errorCodes: codes },
    'graphql operation',
  );
}

/**
 * One span per operation, named `GRAPHQL <operation name>`, as the parent of the service calls its resolvers make
 * (C20), and one log line with the operation name and error codes. Never the query text or variables.
 */
export function operationPlugin(): Plugin<GraphqlContext> {
  return {
    onExecute: ({ args, executeFn, setExecuteFn }) => {
      const ctx = args.contextValue as Partial<GraphqlContext>;
      const operation = operationNameOf(args.document, args.operationName);
      const trace = currentTrace();
      const span = telemetry().serverSpan('GRAPHQL', operation, trace?.traceparent);
      if (span && trace) {
        setExecuteFn((execArgs) =>
          runWithTrace({ ...trace, traceparent: span.traceparent }, () => executeFn(execArgs)),
        );
      }
      return {
        onExecuteDone: ({ result }) => finishOperation(ctx, operation, span, result),
      };
    },
  };
}
