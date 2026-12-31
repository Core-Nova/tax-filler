import type { BillingApi } from '@taxfiller/api-types';

type Billing = BillingApi.components['schemas'];

/** What billing-service takes and answers on `/v1/plans` (V31) and `/v1/plan-purchases` (V14); passed on as they are. */
export type PlanPurchaseInput = Billing['PlanPurchaseInput'];
export type PlanWithdrawalInput = Billing['PlanWithdrawalInput'];
export type PlanPurchase = Billing['PlanPurchase'];
export type PlanPurchaseList = Billing['PlanPurchaseList'];
export type PlanOfferList = Billing['PlanOfferList'];
/** V31: the payment provider's page for a purchase's price (billing's `CheckoutLink`). */
export type PlanCheckoutLink = Billing['CheckoutLink'];
/** V42: the plan's terms, the stored confirmation of a purchase and what runs or is owed before a deletion. */
export type PlanTermsText = Billing['PlanTermsText'];
export type PlanConfirmation = Billing['PlanConfirmation'];
export type PlanClosingCheck = Billing['PlanClosingCheck'];
export type PlanLanguage = 'bg' | 'en';

/** The caller of a plan route: the token is the person's own, never an acting one (in person only). */
export interface PlanCaller {
  userId: string;
  roles: string[];
  token: string;
  /** True while an accountant acts for a client in this session. */
  acting: boolean;
}
