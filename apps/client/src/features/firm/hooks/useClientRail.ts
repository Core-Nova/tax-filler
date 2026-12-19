import { useI18n } from '../../../providers';
import { useFirm } from './FirmProvider';
import { useLiveRefresh } from './FirmLive';
import { useLoad } from '../../../api/query/useLoad';

/** The rail of a client page (one BFF read); it follows the live events of the things it shows. */
export function useClientRail(clientId: string) {
  const { api } = useFirm();
  const { lang } = useI18n();
  const load = useLoad(() => api.clientRail(clientId), `${lang}:${clientId}`);
  useLiveRefresh(load.reload, ['client', 'job', 'invoice', 'engagement', 'aml-file', 'assignment']);
  return load;
}
