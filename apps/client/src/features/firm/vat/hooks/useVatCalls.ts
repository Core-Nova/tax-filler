import { useCalls } from '../../accounting/hooks/useCalls';
import { vatNotice } from '../model/notices';

/** Runs the writes of a VAT screen one at a time; a refused one leaves its sentence as the notice. */
export const useVatCalls = () => useCalls(vatNotice);
