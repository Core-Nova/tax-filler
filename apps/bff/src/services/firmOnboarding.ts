import type { FirmService } from '../models/records.js';

/** One page per list: the services' own maximum. More open enquiries than this is past what one board shows. */
export const ONBOARDING_LIMIT = 100;

/** One list the onboarding board reads: its section, owner, record type and status filter. */
export interface OnboardingList {
  key: string;
  service: FirmService;
  type: string;
  status?: string;
}

/**
 * The lists of the onboarding board (bff-firm.yaml `firmOnboarding`), in the order the screen reads them. The first,
 * the firm's leads, decides: practice answers 404 while `firm.crm` is off, and that is the screen's answer. Prospects,
 * meetings, AML files, proposals and intake forms are joined to the leads by client id in the app.
 */
export const ONBOARDING_LISTS: readonly OnboardingList[] = [
  { key: 'leads', service: 'practice', type: 'leads' },
  { key: 'prospects', service: 'practice', type: 'clients', status: 'prospect' },
  { key: 'meetings', service: 'work', type: 'meetings' },
  { key: 'aml-files', service: 'compliance', type: 'aml-files' },
  { key: 'proposals', service: 'practice', type: 'proposals' },
  { key: 'intake-forms', service: 'practice', type: 'intake-forms' },
];
