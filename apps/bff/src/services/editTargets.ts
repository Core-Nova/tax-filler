import type { EditTarget, MissingEntry } from '../models/finish.js';

/** Where a missing entry is fixed: the client opens exactly this place. */
export function targetOfMissing(entry: Pick<MissingEntry, 'kind' | 'key'>): EditTarget {
  switch (entry.kind) {
    case 'QUESTION':
      return { screen: 'interview', key: entry.key };
    case 'DOCUMENT':
      return { screen: 'documents', key: entry.key };
    default:
      return { screen: 'details', key: entry.key };
  }
}

/** What the review needs to turn a provenance ref into a place to edit. */
export interface RefContext {
  /** Income id to the refs of that income. */
  incomeRefs: Map<string, string[]>;
  /** Document id (an `item:` ref) to its document type; unknown ids are kept as the key. */
  docTypeById: Map<string, string>;
}

function direct(ref: string, ctx: RefContext): EditTarget | null {
  const sep = ref.indexOf(':');
  if (sep < 0) return null;
  const kind = ref.slice(0, sep);
  const id = ref.slice(sep + 1);
  if (!id) return null;
  if (kind === 'answer') return { screen: 'interview', key: id };
  if (kind === 'item') return { screen: 'documents', key: ctx.docTypeById.get(id) ?? id };
  return null;
}

/**
 * The place behind the first ref: `answer:<key>` is a question, `item:<id>` a document, anything
 * else has no Edit link. With `throughIncome` an `income:<id>` ref is followed to the refs of that
 * income (used for warnings, which name the income they are about).
 */
export function targetOfRefs(
  refs: string[] | undefined,
  ctx: RefContext,
  throughIncome: boolean,
): EditTarget | null {
  const first = refs?.[0];
  if (first === undefined) return null;
  if (!throughIncome || !first.startsWith('income:')) return direct(first, ctx);
  const incomeRefs = ctx.incomeRefs.get(first.slice('income:'.length)) ?? [];
  for (const ref of incomeRefs) {
    const target = direct(ref, ctx);
    if (target) return target;
  }
  return null;
}
