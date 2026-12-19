import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

/** AF40: a saved card or direct-debit mandate (display hints only), and the kinds on offer. */
export type SavedMethod = Schemas['SavedMethod'];
export type MethodKind = SavedMethod['kind'];
