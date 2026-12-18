/** The GraphQL answer of `FirmToday` (contracts/graphql) as the `FirmScreen` of `GET /api/firm/v1/today` (GQ04). */
import type { FirmScreen } from '@taxfiller/api-types';
import type { FirmTodayQuery } from '../../../graphql/generated';

type GraphqlSection = NonNullable<FirmTodayQuery['firmToday']>['sections'][number];

function sectionOf(section: GraphqlSection): FirmScreen['sections'][number] {
  return {
    ...(section.key !== null ? { key: section.key } : {}),
    ...(section.count !== null ? { count: section.count } : {}),
    ...(section.items !== null ? { items: section.items as Record<string, unknown>[] } : {}),
  };
}

/** The screen; null when the part was refused (`not_found` outside a firm, `upstream_error`, ...). */
export function screenFromGraphql(data: FirmTodayQuery | undefined): FirmScreen | null {
  const screen = data?.firmToday;
  if (!screen) return null;
  return {
    sections: screen.sections.map(sectionOf),
    ...(screen.partial ? { partial: screen.partial } : {}),
  };
}
