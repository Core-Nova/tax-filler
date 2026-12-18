import type {
  BffFirmApi,
  PortalHome,
  PortalTodo,
  RecordEnvelope,
  RecordPage,
} from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

export type { PortalHome, PortalTodo, RecordEnvelope, RecordPage };
export type PortalEntity = Schemas['PortalEntity'];
export type PortalAccount = Schemas['Account'];
export type UploadTarget = Schemas['UploadTarget'];
export type UploadRequest = Schemas['UploadRequest'];
export type CheckoutLink = Schemas['CheckoutLink'];
/** AF43: a request for a rating and its answer, and the prompt (what to ask now, the latest answer still open to change). */
export type PortalFeedback = Schemas['PortalFeedback'];
export type PortalFeedbackPrompt = Schemas['PortalFeedbackPrompt'];
/** AF05: whether the contact the client deals with is away today, until when and who replies. */
export type PortalAway = Schemas['PortalAway'];
/** AF27: the firm's display name, accent colour with its AA text colour, and logo (a `data:` address). */
export type PortalBranding = Schemas['PortalBranding'];

/** AF27: the client group and entity chosen in the portal header; absent: everything the contact may see. */
export interface PortalView {
  client?: string | undefined;
  entity?: string | undefined;
}
