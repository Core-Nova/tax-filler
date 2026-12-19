import type { components } from '@taxfiller/api-types';

type Schemas = components['schemas'];

/** Shapes of the delegation routes (bff.yaml): ids only, the BFF sends no names. */
export type Grant = Schemas['Grant'];
export type Invitation = Schemas['Invitation'];
export type InvitationCreate = Schemas['InvitationCreate'];
export type MyDelegations = Schemas['MyDelegations'];
export type ClientEntry = Schemas['ClientEntry'];
export type Acting = Schemas['Acting'];
