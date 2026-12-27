import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { DocItem } from '../../../documents/types';
import { useAuth } from '../../../providers';
import { returnUseQuery } from '../api/documentTypeQueries';

/** What the return does with one type; undefined while it is asked, or when nobody answered. */
export function useReturnUse(caseId: string, docType: string | undefined) {
  const { api } = useAuth();
  const query = useQuery({
    ...returnUseQuery(api, caseId, docType ?? ''),
    enabled: caseId !== '' && docType !== undefined,
  });
  return query.data;
}

/** The types a person added a document as that the scan could not name: only for those the app has to ask. */
function unreadTypes(documents: readonly DocItem[]): string[] {
  const types = documents.flatMap((d) =>
    d.status === 'unknown' && !d.typed && d.typeHint && d.typeHint !== 'other' ? [d.typeHint] : [],
  );
  return [...new Set(types)].sort((a, b) => a.localeCompare(b));
}

/** Those of the types the return takes nothing from: their documents are kept, not "could not read". */
export function useOnlyKept(
  caseId: string | undefined,
  documents: readonly DocItem[],
  listed: readonly { docType: string }[],
): ReadonlySet<string> {
  const { api } = useAuth();
  const asked = unreadTypes(documents).filter((t) => !listed.some((r) => r.docType === t));
  const results = useQueries({
    queries: asked.map((t) => ({
      ...returnUseQuery(api, caseId ?? '', t),
      enabled: caseId !== undefined,
    })),
  });
  const kept = asked.filter((_, i) => results[i]?.data === 'keeps').join(' ');
  return useMemo(() => new Set(kept === '' ? [] : kept.split(' ')), [kept]);
}
