import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { useFlag } from '../../flags/useFlag';
import { type PackRef, appliesQuery, draftQuery } from '../api/advanceTaxQueries';
import { EMPTY_DRAFT } from '../model/draft';

/** Whether the calculator exists for this person (flag `portal.advance_tax`); tax-engine answers 404 while it is off. */
export const useAdvanceTaxOn = (): boolean => useFlag('portal.advance_tax');

/**
 * Whether Home offers it: when "My obligations" said in this session that the tax applies, or an income was typed already.
 * Without "My obligations" nobody can tell, so it is offered to everyone.
 */
export function useAdvanceTaxOnHome(): boolean {
  const on = useAdvanceTaxOn();
  const profile = useFlag('portal.obligations');
  const { data: applies } = useQuery(appliesQuery());
  return on && (applies || !profile);
}

/** Keeps for this session (in memory) whether the obligations of the person include the tax. */
export function useRememberAdvanceTax(applies: boolean): void {
  const queries = useQueryClient();
  useQuery(appliesQuery()); // an entry that was never observed would be dropped after some minutes
  useEffect(() => {
    queries.setQueryData(appliesQuery().queryKey, applies);
  }, [queries, applies]);
}

/** Opens the calculator, on [quarter] when one is meant. The quarter travels in memory, not in the address. */
export function useOpenAdvanceTax(): (pack: PackRef, quarter?: number) => void {
  const queries = useQueryClient();
  const router = useRouter();
  return useCallback(
    (pack, quarter) => {
      queries.setQueryData(draftQuery(pack).queryKey, (draft = EMPTY_DRAFT) => ({
        ...draft,
        quarter: quarter ?? null,
      }));
      router.push('/advance-tax');
    },
    [queries, router],
  );
}
