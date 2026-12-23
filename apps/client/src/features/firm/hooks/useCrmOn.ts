import { useI18n } from '../../../providers';
import { useLoad } from '../../../api/query/useLoad';
import { useFirm } from './FirmProvider';

/** What the probe resolves to when the member may not read clients: no read, nothing shown. */
const SKIPPED = Promise.resolve(null);

/**
 * Whether practice-service's `firm.crm` flag is on for the firm, for a menu entry of a CRM screen (onboarding). The
 * flag is not a client flag (its targeting key is the firm), so one small read of the leads asks the service: an answer
 * means on, 404 means off. False while it loads, when it fails, and without `enabled` (no `client.read`, no read made).
 */
export function useCrmOn(enabled: boolean): boolean {
  const { api } = useFirm();
  const { lang } = useI18n();
  const { state } = useLoad(
    () => (enabled ? api.list('leads', { limit: 1 }) : SKIPPED),
    `${lang}:crm:${String(enabled)}`,
  );
  return enabled && state.status === 'ready' && state.data !== null;
}
