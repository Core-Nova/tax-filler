/** The GraphQL answer of `HomeScreen` (contracts/graphql) as the view models the REST reads give (GQ04). */
import { withoutNulls } from '../../../graphql/errors';
import type { HomeScreenQuery } from '../../../graphql/generated';
import type { CaseInfo } from '../../../interview/types';
import type { HomeData } from './home';

type GraphqlCase = NonNullable<HomeScreenQuery['cases']>[number];

/** A case as `GET /api/v1/cases` gives it: GraphQL sends an absent optional field as null, REST leaves it out. */
function caseOf(c: GraphqlCase): CaseInfo {
  return withoutNulls(c) as unknown as CaseInfo;
}

/**
 * The person's cases; null when the part was refused (the REST read failing). The list holds every field of the
 * REST `Case` the app uses.
 */
export function casesFromGraphql(data: HomeScreenQuery | undefined): CaseInfo[] | null {
  return data?.cases ? data.cases.map(caseOf) : null;
}

/**
 * The home view; null when the part was refused. `home.case` carries only the fields the operation names, so the
 * full case (currency and the rest) comes from the same answer's `cases`, which holds it.
 */
export function homeFromGraphql(data: HomeScreenQuery | undefined): HomeData | null {
  const home = data?.home;
  if (!home) return null;
  const own = home.case;
  const full = own ? data.cases?.find((c) => c.id === own.id) : undefined;
  const next: HomeData['next'] = { screen: home.next.screen };
  if (home.next.key) next.key = home.next.key;
  return {
    case: own ? ((full ? caseOf(full) : { ...withoutNulls(own), currency: '' }) as CaseInfo) : null,
    stages: home.stages.map((s) => ({ id: s.id, state: s.state })),
    progress: home.progress
      ? { answered: home.progress.answered, total: home.progress.total }
      : null,
    missingCount: home.missingCount,
    next,
  };
}
