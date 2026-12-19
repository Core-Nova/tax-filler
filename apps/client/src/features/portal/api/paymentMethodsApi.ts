import { createContext, useContext, useMemo } from 'react';
import type { BffFirmApi } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';
import type { RelayedAttempt } from '../model/relayedAttempt';
import type { MethodKind, SavedMethod } from '../model/methodTypes';
import { useAuth } from '../../../providers';

type Schemas = BffFirmApi.components['schemas'];

/** AF40: a saved card or direct-debit mandate (display hints only), the list with the kinds on offer, an attempt. */
export type { SavedMethod, MethodKind };
export type SavedMethodList = Schemas['SavedMethodList'];
export type SavedMethodSetup = Schemas['SavedMethodSetup'];
export type PaymentAttempt = RelayedAttempt;
export type PaymentAttemptList = Omit<Schemas['PaymentAttemptList'], 'items'> & {
  items: RelayedAttempt[];
};

/**
 * The portal's saved payment methods and payments with them (`/api/portal/v1/payment-methods`,
 * `/api/portal/v1/invoices/{id}/charges|attempts`). Card numbers and IBANs never pass here: saving opens the payment
 * provider's page. Tests pass a fake through [PaymentMethodsApiContext].
 */
export interface PaymentMethodsApi {
  list(): Promise<SavedMethodList>;
  save(clientId: string, kind: MethodKind): Promise<SavedMethodSetup>;
  remove(id: string): Promise<void>;
  /** Pays with a saved card; [key] makes a repeat the same payment. */
  charge(invoiceId: string, paymentMethodId: string, key: string): Promise<PaymentAttempt>;
  attempts(invoiceId: string): Promise<PaymentAttemptList>;
}

const BASE = '/api/portal/v1';
const seg = encodeURIComponent;

export class HttpPaymentMethodsApi implements PaymentMethodsApi {
  constructor(private readonly api: Api) {}

  list() {
    return this.api.request<SavedMethodList>('GET', `${BASE}/payment-methods`, undefined, {
      retries: 0,
    });
  }

  save(clientId: string, kind: MethodKind) {
    return this.api.request<SavedMethodSetup>('POST', `${BASE}/payment-methods`, {
      clientId,
      kind,
    });
  }

  remove(id: string) {
    return this.api.request<void>('DELETE', `${BASE}/payment-methods/${seg(id)}`);
  }

  charge(invoiceId: string, paymentMethodId: string, key: string) {
    return this.api.request<PaymentAttempt>(
      'POST',
      `${BASE}/invoices/${seg(invoiceId)}/charges`,
      { paymentMethodId },
      { idempotencyKey: key },
    );
  }

  attempts(invoiceId: string) {
    return this.api.request<PaymentAttemptList>(
      'GET',
      `${BASE}/invoices/${seg(invoiceId)}/attempts`,
      undefined,
      { retries: 0 },
    );
  }
}

/** A test (or a story) puts its own API here; the screens otherwise use the app's request layer. */
export const PaymentMethodsApiContext = createContext<PaymentMethodsApi | null>(null);

export function usePaymentMethodsApi(): PaymentMethodsApi {
  const given = useContext(PaymentMethodsApiContext);
  const auth = useAuth();
  return useMemo(() => given ?? new HttpPaymentMethodsApi(auth.api), [given, auth.api]);
}
