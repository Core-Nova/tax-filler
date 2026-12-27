import { useApiOf } from '../../accounting/hooks/useApiOf';
import { type AccountingCalls, accountingCalls } from '../api/accountingApi';

/** The accounting calls over the app's request layer; their texts follow the language switch. */
export const useAccountingApi = (): AccountingCalls => useApiOf(accountingCalls);
