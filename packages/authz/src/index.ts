import {
  DELEGATE_SCOPES,
  PERMISSIONS,
  type Bundle,
  type Condition,
  type Permission,
} from './catalogue.generated.js';

export * from './catalogue.generated.js';

/** Narrows a string from a token or a request to a catalogue permission. */
export function isPermission(key: string): key is Permission {
  return Object.hasOwn(PERMISSIONS, key);
}

/** Every permission a bundle names, unconditional and conditional. */
export function bundlePermissions(bundle: Bundle): Permission[] {
  const conditional = Object.keys(bundle.conditional) as Permission[];
  return [...bundle.permissions, ...conditional];
}

/** The condition a bundle attaches to a permission, or undefined when it holds outright or not at all. */
export function conditionOf(bundle: Bundle, permission: Permission): Condition | undefined {
  return bundle.conditional[permission];
}

/** The permission a delegate gets from a grant scope, or undefined for a scope that grants none. */
export function permissionForScope(scope: string): Permission | undefined {
  return Object.hasOwn(DELEGATE_SCOPES, scope) ? DELEGATE_SCOPES[scope] : undefined;
}

export * from './model.js';
export { JURISDICTION_PERMISSIONS } from './workspace.js';
export { decide, WRITE_PERMISSIONS } from './decide.js';
export {
  DEFAULT_SAMPLING,
  failsClosed,
  isReadPermission,
  keepsRecord,
  toDecisionRecord,
  type DecisionRecord,
  type DecisionRecordInput,
  type DecisionSampling,
} from './record.js';
