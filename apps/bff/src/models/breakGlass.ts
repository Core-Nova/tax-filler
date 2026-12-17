/**
 * An opened break-glass session (PV13b) as the BFF holds it for one admin session: the read-only token identity issued
 * (SUPPORT role, claim `bg` naming one user) and what the banner shows. Kept server side under the admin session id,
 * never sent to the browser.
 */
export interface BreakGlassContext {
  /** identity's break-glass session id */
  id: string;
  /** the account whose data the token reads (`bg.sub`) */
  userId: string;
  ticket: string;
  reason: string;
  accessToken: string;
  /** epoch milliseconds: when the token stops working */
  expiresAt: number;
}

/** Where the BFF keeps the context; the key is the admin session id, so it ends with that session. */
export interface BreakGlassStore {
  get(adminSessionId: string): Promise<BreakGlassContext | undefined>;
  set(adminSessionId: string, context: BreakGlassContext, ttlSeconds: number): Promise<void>;
  delete(adminSessionId: string): Promise<void>;
}

/** What the browser learns about the open session: never the token. */
export interface BreakGlassView {
  id: string;
  userId: string;
  ticket: string;
  reason: string;
  expiresAt: string;
}

export function viewOf(context: BreakGlassContext): BreakGlassView {
  return {
    id: context.id,
    userId: context.userId,
    ticket: context.ticket,
    reason: context.reason,
    expiresAt: new Date(context.expiresAt).toISOString(),
  };
}
