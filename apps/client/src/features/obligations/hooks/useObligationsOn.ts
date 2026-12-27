import { useFlag } from '../../flags/useFlag';

/** Whether "My obligations" exists for this person (flag `portal.obligations`); tax-engine answers 404 while it is off. */
export const useObligationsOn = (): boolean => useFlag('portal.obligations');
