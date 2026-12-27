import type { AccountSum, DueDate } from './types';

/** Which sums are paid by which deadline. The dates come from the rules; the sums from the month. */
const PAID_BY: Partial<Record<DueDate['rule'], AccountSum['account'][]>> = {
  contributions_payment_monthly: ['social', 'pension_funds', 'health'],
  employment_tax_payment_monthly: ['tax'],
};

export interface Payment {
  account: AccountSum['account'];
  amount: string;
  due: DueDate | null;
}

/** The sum for each account with its last day; an account without a known deadline keeps its sum and says so. */
export const paymentsOf = (accounts: AccountSum[], due: DueDate[]): Payment[] =>
  accounts.map(({ account, amount }) => ({
    account,
    amount,
    due: due.find((d) => PAID_BY[d.rule]?.includes(account)) ?? null,
  }));

/** The deadlines that are a declaration and not a payment. */
export const declarationsDue = (due: DueDate[]): DueDate[] => due.filter((d) => !PAID_BY[d.rule]);
