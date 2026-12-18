/**
 * The portal module of the BFF (AX13 slice B): `/api/portal/v1` for a client's portal contacts
 * (contracts/openapi/bff-firm.yaml, tag `portal`). The services decide every permission; the BFF only knows which client
 * groups the contact has portal access to, from practice-service's `practice.portal.access_changed.v1`.
 */
import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

export type PortalHome = Schemas['PortalHome'];
export type PortalLatest = Schemas['PortalLatest'];
export type PortalTodo = Schemas['PortalTodo'];
export type PortalEntity = Schemas['PortalEntity'];
export type UploadTarget = Schemas['UploadTarget'];
export type PortalAccount = Schemas['Account'];
/** AF27: the firm's display name, accent colour (with its AA text colour) and logo as a `data:` address. */
export type PortalBranding = Schemas['PortalBranding'];

/** What the BFF reads from a portal contact's access token. */
export interface PortalClaims {
  /** Token `sub`: the contact's identity account. */
  accountId: string;
  /** Token `ws`: the firm whose portal this is. */
  firmId: string;
}

/** One active portal access of a contact (ids and right codes only), as practice-service announced it. */
export interface PortalAccess {
  accessId: string;
  firmId: string;
  accountId: string;
  contactId: string;
  clientId: string;
  /** The entities of the client group the access names; empty: all of them. */
  entityIds: string[];
  /** `sign`, `pay`, `upload`, `approve`. */
  rights: string[];
  /** `occurredAt` of the event that wrote it, so an older redelivery never overwrites a newer state. */
  at: string;
}

/** The payload of `practice.portal.access_changed.v1` (contracts/asyncapi/events.yaml). */
export interface PortalAccessChanged {
  eventId: string;
  occurredAt: string;
  firmId: string;
  portalAccessId: string;
  clientId: string;
  contactId: string;
  accountId: string | null;
  active: boolean;
  rights: string[];
  entityIds: string[];
}

/**
 * The portal accesses the BFF knows (a projection of `practice.portal.access_changed.v1`, shared by the replicas).
 * An interface so tests and local runs can keep it in memory.
 */
export interface PortalAccessStore {
  /** The contact's active accesses in the firm, ordered by client group id. */
  accessesOf(firmId: string, accountId: string): Promise<PortalAccess[]>;
  /** Applies one event: keeps an active access with an account, removes anything else (idempotent). */
  apply(event: PortalAccessChanged): Promise<void>;
}

/** Invoice statuses that leave something to pay: each is a `pay` to-do on the portal home. */
export const PAYABLE_INVOICE_STATUSES = new Set(['issued', 'partial', 'overdue']);

/** Invoices read for the home's `pay` to-dos (newest first). */
export const HOME_INVOICE_LIMIT = 50;

/** Messages read per chat for the home's latest line (the newest is at the end of the page). */
export const HOME_MESSAGE_LIMIT = 50;

/** Pages of a chat followed to its end for the home's latest line. */
export const HOME_MESSAGE_PAGES = 5;

/** Entities read per client group for the switcher. */
export const ENTITY_LIMIT = 100;
