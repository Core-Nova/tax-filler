import { useI18n } from '../../../providers';
import { useLoad } from '../../../api/query/useLoad';
import { useFirm } from './FirmProvider';
import { useLiveRefresh } from './FirmLive';

/** The record types whose changes move a card of the onboarding board. */
const LIVE_TYPES = ['lead', 'client', 'meeting', 'aml-file', 'proposal', 'intake-form'];

/** The onboarding board (one BFF read); it reads again when something it shows changes. */
export function useOnboarding() {
  const { api } = useFirm();
  const { lang } = useI18n();
  const load = useLoad(() => api.onboarding(), lang);
  useLiveRefresh(load.reload, LIVE_TYPES);
  return load;
}
