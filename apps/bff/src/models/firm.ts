/**
 * The firm module of the BFF (AX13): `/api/firm/v1` screens composed from the firm services (contracts/openapi/
 * bff-firm.yaml). Screens carry ids, counts and keys; labels come from the copy catalogue (models/recordCopy.ts).
 */
import type {
  FirmMe,
  FirmScreen,
  FirmSearchResult,
  FirmSettings,
  InsightsApi,
  RecordType,
} from '@taxfiller/api-types';

export type Screen = FirmScreen;
export type Section = NonNullable<FirmScreen['sections']>[number];
export type SearchResult = FirmSearchResult;
export type Me = FirmMe;
export type Firm = FirmSettings;

export type Today = InsightsApi.components['schemas']['Today'];
export type Planner = InsightsApi.components['schemas']['Planner'];
export type Report = InsightsApi.components['schemas']['Report'];
export type SearchHit = InsightsApi.components['schemas']['SearchHit'];
export type SearchType = InsightsApi.components['schemas']['SearchType'];

/** What the BFF reads from the member's access token: the active firm (`ws`) and the roles held there (`ws_roles`). */
export interface FirmClaims {
  /** Token `sub`: the member id every firm service uses (assignee, preparer, `today/{memberId}`). */
  memberId: string;
  firmId: string;
  roles: string[];
}

/** The `ws_roles` value of a portal contact: such a token reaches the portal, never `/api/firm`. */
export const CONTACT_ROLE = 'contact';

/** The record type of each insights search hit type, so the client opens the right record panel. */
export const SEARCH_TYPES: Record<SearchType, RecordType> = {
  client: 'clients',
  entity: 'entities',
  person: 'contacts',
  job: 'jobs',
  file: 'files',
  invoice: 'invoices',
  thread: 'threads',
};

/** The record type whose copy labels a planner item's state. */
export const PLANNER_STATE_TYPES: Record<string, RecordType> = {
  job_due: 'jobs',
  deadline: 'deadlines',
  meeting: 'meetings',
  absence: 'absences',
};

/** Hits of one search (contract: at most 20). */
export const SEARCH_LIMIT = 20;

/** Rows of each list section of a composed screen. */
export const SECTION_LIMIT = 10;
