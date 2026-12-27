import type { AdvanceTaxLayout } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { type ReadFailure, readFailure } from '../../../api/query/readFailure';
import { useAuth } from '../../../providers';
import { jurisdictionsQuery } from '../../home';
import { type PackRef, layoutQuery } from '../api/advanceTaxQueries';

type PackState =
  | { status: 'loading' }
  | { status: ReadFailure }
  | { status: 'ready'; pack: PackRef; layout: AdvanceTaxLayout };

const NO_PACK: PackRef = { country: '', year: 0 };

/** The rule pack the page is about (the newest open year of the person's country) and what its form asks. */
export function useAdvanceTaxPack(): { state: PackState; retry: () => void } {
  const { api } = useAuth();
  const listing = useQuery(jurisdictionsQuery(api));
  const chosen = listing.data?.default;
  const pack = chosen ? { country: chosen.country, year: chosen.taxYear } : null;
  const layout = useQuery({ ...layoutQuery(api, pack ?? NO_PACK), enabled: pack !== null });
  const failed = [listing, layout].find((q) => q.isError && q.data === undefined);
  return {
    state: stateOf(pack, layout.data, listing.data !== undefined, failed?.error),
    retry: () => void failed?.refetch(),
  };
}

function stateOf(
  pack: PackRef | null,
  layout: AdvanceTaxLayout | undefined,
  listed: boolean,
  error: unknown,
): PackState {
  if (pack && layout) return { status: 'ready', pack, layout };
  if (error) return { status: readFailure(error) };
  // the list is there and names no country and year
  return { status: listed && !pack ? 'unavailable' : 'loading' };
}
