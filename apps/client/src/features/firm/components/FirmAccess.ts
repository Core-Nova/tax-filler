// What the firm-area features (public page settings) read of the firm: its session, directory and rules. Kept out of
// index.ts on purpose: the index is reachable from the portal routes, and the firm texts load only with the firm area.
export { useFirm } from '../hooks/FirmProvider';
export { useDirectory } from '../hooks/useDirectory';
export { can } from '../model/more';
export { referralOf } from '../model/crm';
export { titleOf } from '../model/rows';
