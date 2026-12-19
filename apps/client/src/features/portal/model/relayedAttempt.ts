import type { BffFirmApi } from '@taxfiller/api-types';

type Generated = BffFirmApi.components['schemas']['PaymentAttempt'];

/**
 * A payment attempt as the BFF relays it (OP14). It mirrors the BFF answer: `requires_action` with an optional
 * `actionUrl` (kept by the BFF only for an allowed https address) and the reason `authentication_failed`. The generated
 * type of the firm contract can replace this once it carries them.
 */
export type RelayedAttempt = Omit<Generated, 'status' | 'failureReason'> & {
  status: Generated['status'] | 'requires_action';
  failureReason?: NonNullable<Generated['failureReason']> | 'authentication_failed';
  actionUrl?: string;
};
