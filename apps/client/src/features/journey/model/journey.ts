import type { JourneyStep, PortalJourney, PortalPoa } from './types';

export const POAS_PATH = '/portal/poas';
export const QUESTIONNAIRE_PATH = '/portal/return/questionnaire';
const DOCUMENTS_PATH = '/portal/documents';

/** Where a step of the stepper leads; `undefined`: nothing to open (the step waits or is not offered). */
export function stepPath(step: JourneyStep): string | undefined {
  if (step.state === 'unavailable' || step.state === 'waiting') return undefined;
  const paths: Record<JourneyStep['key'], string> = {
    questionnaire: QUESTIONNAIRE_PATH,
    documents: DOCUMENTS_PATH,
    signatures: '/portal/proposals',
    return: '/portal/return',
    payment: '/portal/invoices',
  };
  return paths[step.key];
}

/** The copy key of a step's title and of its state. */
export const stepTitleKey = (key: JourneyStep['key']) => `portal.journey.step.${key}`;
export const stepStateKey = (state: JourneyStep['state']) => `portal.journey.state.${state}`;

/** The journey is worth showing when it has its steps; `unavailable` steps are shown as such. */
export const hasSteps = (journey: PortalJourney) => journey.steps.length > 0;

/** Whether the text waits for her approval (V45): out to her, not approved yet and complete. */
export const isOpen = (poa: PortalPoa) => poa.canApprove && poa.text != null;

/** The status line: an approval leaves a power `signing`, which reads as approved. */
export const poaStatusKey = (poa: PortalPoa) =>
  `portal.poa.status.${poa.status === 'signing' && poa.approval ? 'approved' : poa.status}`;

/** Approving needs the tick, a typed name of 2 to 120 characters and the hash of the text shown. */
export function canApprovePoa(name: string, consent: boolean, contentHash: string | null): boolean {
  const length = name.trim().length;
  return consent && length >= 2 && length <= 120 && Boolean(contentHash);
}

/** The copy key of a refusal. */
export function poaProblemKey(code: string | null): string | null {
  if (!code) return null;
  if (code === 'content_changed') return 'portal.poa.changed';
  if (code === 'transition_not_allowed') return 'portal.poa.notOpen';
  return 'portal.poa.failed';
}
