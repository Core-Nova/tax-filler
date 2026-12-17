import { useFocusEffect } from 'expo-router';
import type { Jurisdictions, PackJurisdiction } from '@taxfiller/api-types';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../providers';
import type { CaseInfo } from '../../../interview/types';
import { startChoices } from '../model/returns';

export interface ReturnsState {
  cases: CaseInfo[];
  choices: PackJurisdiction[];
  failed: boolean;
  start: (j: PackJurisdiction) => void;
}

/**
 * The person's cases and the jurisdictions they may start (CY17). Any failure leaves both empty: Home then shows
 * only its usual single return, never an error for something extra.
 */
export function useReturns(signedIn: boolean): ReturnsState {
  const { api } = useAuth();
  const [cases, setCases] = useState<CaseInfo[]>([]);
  const [listing, setListing] = useState<Jurisdictions | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    Promise.all([api.listCases(), api.jurisdictions()])
      .then(([c, j]) => {
        setCases(c);
        setListing(j);
      })
      .catch(() => undefined);
  }, [api]);
  useEffect(() => {
    if (signedIn) reload();
  }, [signedIn, reload]);
  useFocusEffect(
    useCallback(() => {
      if (signedIn) reload();
    }, [signedIn, reload]),
  );
  const start = useCallback(
    (j: PackJurisdiction) => {
      setFailed(false);
      api
        .createCase(j.taxYear, j.country)
        .then(reload)
        .catch(() => setFailed(true));
    },
    [api, reload],
  );
  return { cases, choices: startChoices(listing, cases), failed, start };
}
