import type { DenyReason, Permission, RoleName } from './catalogue.generated.js';

/** The delegation a delegated token was exchanged under: its id, scopes, tax years and end (null: open). */
export interface Grant {
  readonly id: string;
  readonly scopes: readonly string[];
  readonly taxYears: readonly number[];
  readonly expiresAt: Date | null;
}

/**
 * A person's token. `sub` is whose data the token is for; `actor` (`act.sub`) is set when someone else acts under
 * `grant`. `amr` says how the session signed in; `azp` is the client the token was issued to (staff permissions need a staff client).
 */
export interface PersonSubject {
  readonly kind: 'person';
  readonly sub: string;
  readonly actor?: string | undefined;
  readonly roles: readonly RoleName[];
  readonly grant?: Grant | undefined;
  readonly amr: readonly string[];
  readonly azp?: string | undefined;
  readonly breakGlassTicket?: string | undefined;
  /** The user the break-glass session was opened for (token claim `bg.sub`). */
  readonly breakGlassSubject?: string | undefined;
  /** The active firm (token claim `ws`). */
  readonly ws?: string | undefined;
  /** The roles held in the active firm (`ws_roles`: firm role keys, or `contact` for a portal contact). */
  readonly wsRoles?: readonly string[] | undefined;
}

/** A service calling with its own client token; `name` is the key of its set in SERVICE_SETS. */
export interface ServiceSubject {
  readonly kind: 'service';
  readonly name: string;
}

export type Subject = PersonSubject | ServiceSubject;

/** What is asked about. `owner` is absent for platform records; `locked` once the case is being filed or filed. */
export interface Resource {
  readonly type: string;
  readonly id: string;
  readonly owner?: string | undefined;
  readonly taxYear?: number | undefined;
  readonly locked: boolean;
  /** The firm that owns a firm record (absent for everything else). */
  readonly firm?: string | undefined;
  /** The client group a firm record belongs to, if any. */
  readonly client?: string | undefined;
}

/**
 * What the decision needs from outside: the time and the grants revoked since their tokens were issued. For firm
 * records also the service's projections: `inactiveMembers` (subs deactivated since their token was issued),
 * `restrictedClients` (restricted client id to the subs assigned to it) and `portalAccess` (contact sub to client id
 * to the portal permissions the firm gave them).
 */
export interface DecisionContext {
  readonly now: () => Date;
  readonly revokedGrantIds: ReadonlySet<string>;
  readonly inactiveMembers?: ReadonlySet<string> | undefined;
  readonly restrictedClients?: ReadonlyMap<string, ReadonlySet<string>> | undefined;
  readonly portalAccess?:
    ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<Permission>>> | undefined;
}

export type RelationshipKind = 'owner' | 'delegate' | 'staff' | 'service' | 'member' | 'contact';

export interface Allow {
  readonly decision: 'allow';
  readonly relationship: RelationshipKind;
  readonly bundle: string;
  readonly needsSecondApprover: boolean;
}

export interface Deny {
  readonly decision: 'deny';
  readonly reason: DenyReason;
}

export type Decision = Allow | Deny;

export type { Permission };
