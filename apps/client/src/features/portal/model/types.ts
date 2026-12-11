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
