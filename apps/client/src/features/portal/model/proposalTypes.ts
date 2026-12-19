import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

/** AF32: a proposal as the contact reads it, and the page of them. */
export type PortalProposal = Schemas['PortalProposal'];
export type PortalProposalPage = Schemas['PortalProposalPage'];
