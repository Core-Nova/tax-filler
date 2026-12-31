import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

export type PortalJourney = Schemas['PortalJourney'];
export type JourneyStep = Schemas['JourneyStep'];
export type PortalPoa = Schemas['PortalPoa'];
export type PoaCopy = Schemas['PoaCopy'];
export type NewsConsent = Schemas['NewsConsent'];
export type NewsDecision = 'given' | 'withdrawn';
