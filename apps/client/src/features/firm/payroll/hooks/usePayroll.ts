import { useLoad } from '../../../../api/query/useLoad';
import { useI18n } from '../../../../providers';
import { useApiOf } from '../../accounting/hooks/useApiOf';
import { useCalls } from '../../accounting/hooks/useCalls';
import { type PayrollCalls, payrollCalls } from '../api/payrollApi';
import { payrollNotice } from '../model/notices';
import type { PayrollLayout } from '../model/types';

/** The payroll calls over the app's request layer; their texts follow the language switch. */
export const usePayrollApi = (): PayrollCalls => useApiOf(payrollCalls);

/** Runs the writes of a payroll screen one at a time; a refused one leaves its sentence as the notice. */
export const usePayrollCalls = () => useCalls(payrollNotice);

/** The codes, names and calendar of a year; null while they load and for a year without payroll rules. */
export function useLayout(year: string): PayrollLayout | null {
  const api = usePayrollApi();
  const { lang } = useI18n();
  const { state } = useLoad(() => api.layout(year).catch(() => null), `${lang}:${year}`);
  return state.status === 'ready' ? state.data : null;
}
