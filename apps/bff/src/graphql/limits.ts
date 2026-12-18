import {
  type ASTVisitor,
  type FragmentSpreadNode,
  GraphQLError,
  Kind,
  type OperationDefinitionNode,
  type SelectionNode,
  type SelectionSetNode,
  type ValidationContext,
  type ValidationRule,
} from 'graphql';

/** Extra cost of a top-level field: each one is at least one call to a service. */
export const ROOT_FIELD_COST = 10;

/** A refusal of the whole request before anything runs: 400 with a stable code. */
export function requestError(message: string, code: string, node?: OperationDefinitionNode) {
  return new GraphQLError(message, {
    ...(node ? { nodes: node } : {}),
    // spec false: a 400 also for `application/json` callers (Yoga would answer 200 to those)
    extensions: { code, http: { status: 400, spec: false } },
  });
}

/** The pilot is read-only (ADR 0003): a mutation or subscription is refused, whatever the schema says. */
export const readOnlyRule: ValidationRule = (context) => ({
  OperationDefinition(node) {
    if (node.operation !== 'query') {
      context.reportError(requestError('Only queries are served here', 'read_only', node));
    }
  },
});

interface Walk {
  context: ValidationContext;
  /** Fragment name to its depth; -1 while it is being measured (a cycle, which graphql-js reports itself). */
  fragmentDepths: Map<string, number>;
}

function fragmentDepth(spread: FragmentSpreadNode, walk: Walk): number {
  const name = spread.name.value;
  const known = walk.fragmentDepths.get(name);
  if (known !== undefined) return Math.max(known, 0);
  const fragment = walk.context.getFragment(name);
  if (!fragment) return 0;
  walk.fragmentDepths.set(name, -1);
  const depth = setDepth(fragment.selectionSet, walk);
  walk.fragmentDepths.set(name, depth);
  return depth;
}

function selectionDepth(selection: SelectionNode, walk: Walk): number {
  if (selection.kind === Kind.FIELD) {
    return selection.selectionSet ? 1 + setDepth(selection.selectionSet, walk) : 1;
  }
  if (selection.kind === Kind.INLINE_FRAGMENT) return setDepth(selection.selectionSet, walk);
  return fragmentDepth(selection, walk);
}

function setDepth(set: SelectionSetNode, walk: Walk): number {
  return set.selections.reduce((deepest, s) => Math.max(deepest, selectionDepth(s, walk)), 0);
}

/** Refuses an operation whose fields nest deeper than `max` (fragments followed). */
export function depthLimitRule(max: number): ValidationRule {
  return (context): ASTVisitor => ({
    OperationDefinition(node) {
      const depth = setDepth(node.selectionSet, { context, fragmentDepths: new Map() });
      if (depth > max) {
        context.reportError(requestError('The query is nested too deeply', 'query_too_deep', node));
      }
    },
  });
}

interface Budget {
  context: ValidationContext;
  left: number;
  /** Fragments on the current path: a cycle is counted once (graphql-js reports it itself). */
  path: Set<string>;
}

function spendOnFragment(spread: FragmentSpreadNode, budget: Budget, root: boolean): void {
  const name = spread.name.value;
  const fragment = budget.context.getFragment(name);
  if (!fragment || budget.path.has(name)) return;
  budget.path.add(name);
  spendOnSet(fragment.selectionSet, budget, root);
  budget.path.delete(name);
}

/** Spends 1 per field (plus the root extra); stops as soon as the budget is gone, so a fragment bomb costs nothing. */
function spendOnSet(set: SelectionSetNode, budget: Budget, root: boolean): void {
  for (const selection of set.selections) {
    if (budget.left < 0) return;
    if (selection.kind === Kind.FIELD) {
      budget.left -= root ? 1 + ROOT_FIELD_COST : 1;
      if (selection.selectionSet) spendOnSet(selection.selectionSet, budget, false);
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      spendOnSet(selection.selectionSet, budget, root);
    } else {
      spendOnFragment(selection, budget, root);
    }
  }
}

/** Refuses an operation that costs more than `max` (see `GraphqlSettings.maxCost`). */
export function costLimitRule(max: number): ValidationRule {
  return (context): ASTVisitor => ({
    OperationDefinition(node) {
      const budget: Budget = { context, left: max, path: new Set() };
      spendOnSet(node.selectionSet, budget, true);
      if (budget.left < 0) {
        context.reportError(requestError('The query asks for too much', 'query_too_costly', node));
      }
    },
  });
}
