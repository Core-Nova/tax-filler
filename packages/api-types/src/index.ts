/** Friendly names for the schemas of contracts/openapi/bff.yaml the client uses. */
import type { components } from './generated/bff.js';

export type { components, operations, paths } from './generated/bff.js';

type Schemas = components['schemas'];

export type Me = Schemas['Me'];
export type ClientFlags = Schemas['ClientFlags'];
export type Problem = Schemas['Problem'];
/** Why the permission check refused (contracts/permissions/catalogue.yaml `denyReasons`). */
export type DenyReason = Schemas['DenyReason'];
/** The `code` of a 403: a deny reason or the BFF's own `csrf_token_invalid`. */
export type ForbiddenCode = Schemas['ForbiddenCode'];
export type Localized = Schemas['Localized'];
export type EditTarget = Schemas['EditTarget'];
export type Case = Schemas['Case'];
export type SavedOutcome = Schemas['SavedOutcome'];
export type AccountSessions = Schemas['AccountSessions'];
export type DataAccessPage = Schemas['DataAccessPage'];
export type DataAccessEntry = Schemas['DataAccessEntry'];
export type HomeView = Schemas['HomeView'];
export type MissingPage = Schemas['MissingPage'];
export type Review = Schemas['Review'];
export type ReviewLine = Schemas['ReviewLine'];
export type Preparation = Schemas['Preparation'];
export type PrepareResult = Schemas['PrepareResult'];
export type InterviewResponse = Schemas['InterviewResponse'];
export type RequiredDocument = Schemas['RequiredDocument'];
export type DocumentStatus = Schemas['DocumentStatus'];
export type Document = Schemas['Document'];
export type DocumentsPage = Schemas['DocumentsPage'];
export type CreateDocument = Schemas['CreateDocument'];
export type UploadTicket = Schemas['UploadTicket'];
export type Proposal = Schemas['Proposal'];
export type EstimateRequest = Schemas['EstimateRequest'];
export type EstimateResponse = Schemas['EstimateResponse'];

/** `X-Client-Platform` values; a 426 problem has `code` `client_update_required` (type-only: the client keeps its own literals). */
export type ClientPlatform = 'ios' | 'android' | 'web';
