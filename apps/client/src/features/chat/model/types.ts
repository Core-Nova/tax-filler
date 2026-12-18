import type { BffFirmApi } from '@taxfiller/api-types';

/** AF15: the caller's unread count and the other side's "seen" time in a client's chat (both sides, same shape). */
export type ChatState = BffFirmApi.components['schemas']['ChatState'];
