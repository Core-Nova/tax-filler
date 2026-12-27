import { useApiOf } from '../../accounting/hooks/useApiOf';
import { useCalls } from '../../accounting/hooks/useCalls';
import { type CorporateCalls, corporateCalls } from '../api/corporateApi';
import { corporateNotice } from '../model/notices';

/** The company tax calls over the app's request layer; their texts follow the language switch. */
export const useCorporateApi = (): CorporateCalls => useApiOf(corporateCalls);

/** Runs the writes of a company tax screen one at a time; a refused one leaves its sentence as the notice. */
export const useCorporateCalls = () => useCalls(corporateNotice);
