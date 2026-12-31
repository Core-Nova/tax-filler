import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { purchasePlan } from '../api/planApi';
import {
  NO_CONSENT,
  type PlanOffer,
  type PlanPurchase,
  type PlanReturn,
  type PurchaseConsentValue,
  needsReturn,
  purchaseBody,
  returnErrorKey,
} from '../model/plans';

export interface PlanCheckout {
  /** The plan chosen (the only one on offer is chosen at once). */
  offer: PlanOffer | undefined;
  consent: PurchaseConsentValue;
  busy: boolean;
  /** The code of the last failure, kept next to the button. */
  error: string | undefined;
  /** The plan's terms changed since they were shown: the new ones are loaded, the person asks again. */
  termsChanged: boolean;
  /** The purchase just concluded. */
  done: PlanPurchase | undefined;
  /** The return a one-return plan is bought for; nothing is chosen for the person. */
  target: PlanReturn | undefined;
  chooseReturn: (target: PlanReturn) => void;
  /** Billing's refusal of the named return, kept next to the choice. */
  returnError: ReturnType<typeof returnErrorKey>;
  /** False while one box alone is ticked, no plan (or its return) is chosen or a call runs. */
  canBuy: boolean;
  choose: (key: string) => void;
  setConsent: (next: PurchaseConsentValue) => void;
  buy: () => void;
}

/**
 * The checkout of one plan (V31): choose, tick both early-start boxes or neither, buy once. One `Idempotency-Key` per
 * attempt: a retry after a lost answer sends the same key (the BFF answers the first purchase), and any change of plan,
 * boxes or terms starts a new attempt with a new key. A second press while the call runs is ignored.
 */
export function usePlanCheckout(offers: PlanOffer[]): PlanCheckout {
  const { api } = useAuth();
  const client = useQueryClient();
  const [chosen, setChosen] = useState<string>();
  const [consent, setConsentState] = useState(NO_CONSENT);
  const [error, setError] = useState<string>();
  const [target, setTarget] = useState<PlanReturn>();
  const [returnError, setReturnError] = useState<PlanCheckout['returnError']>();
  const [termsChanged, setTermsChanged] = useState(false);
  const [done, setDone] = useState<PlanPurchase>();
  const attempt = useRef<string | null>(null);
  const inflight = useRef(false);
  const send = useApiMutation({
    mutationFn: (v: { body: NonNullable<ReturnType<typeof purchaseBody>>; key: string }) =>
      purchasePlan(api, v.body, v.key),
    invalidates: [queryKeys.account.planPurchases()],
  });
  const offer =
    offers.find((o) => o.key === chosen) ?? (offers.length === 1 ? offers[0] : undefined);
  const named = offer && needsReturn(offer) ? target : undefined;
  const ready = offer !== undefined && (!needsReturn(offer) || named !== undefined);
  const body = ready ? purchaseBody(offer.key, consent, offer.termsVersion, named) : null;

  const fresh = useCallback(() => {
    attempt.current = null;
    setError(undefined);
    setReturnError(undefined);
  }, []);
  const chooseReturn = useCallback(
    (next: PlanReturn) => {
      fresh();
      setTarget(next);
    },
    [fresh],
  );
  const choose = useCallback(
    (key: string) => {
      fresh();
      setChosen(key);
    },
    [fresh],
  );
  const setConsent = useCallback(
    (next: PurchaseConsentValue) => {
      fresh();
      setConsentState(next);
    },
    [fresh],
  );
  const buy = useCallback(() => {
    if (!body || inflight.current) return;
    inflight.current = true;
    attempt.current ??= newIdempotencyKey();
    setError(undefined);
    setTermsChanged(false);
    void send
      .mutateAsync({ body, key: attempt.current })
      .finally(() => {
        inflight.current = false;
      })
      .then(setDone, (e: unknown) => {
        const code = errorCodeOf(e);
        if (code === 'plan_terms_changed') {
          attempt.current = null;
          setTermsChanged(true);
          void client.invalidateQueries({ queryKey: queryKeys.account.plans() });
        } else {
          setError(code);
          setReturnError(e instanceof ApiError ? returnErrorKey(e.errors) : undefined);
        }
      });
  }, [body, send, client]);

  return {
    offer,
    consent,
    target,
    chooseReturn,
    returnError,
    busy: send.isPending,
    error,
    termsChanged,
    done,
    canBuy: body !== null && !send.isPending,
    choose,
    setConsent,
    buy,
  };
}
