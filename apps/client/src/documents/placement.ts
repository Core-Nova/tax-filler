/**
 * Where a document is shown (TX21). A person adds a file to a tile; the scan may read another type. The document stays
 * on the tile it was added to and the app asks, so nothing moves by itself and nothing is lost. Pure, no React.
 */
import type { DocItem, RequiredDoc, TileState } from './types';

/** The catch-all type: no tile of its own, its documents are listed under "added by you". */
export const OTHER = 'other';

interface DocumentPlace {
  /** The type whose tile holds the document; undefined when nobody knows it. */
  docType: string | undefined;
  /** The type the scan read, when it differs from where the document is. */
  readType?: string;
  /** Nobody said yet whether the document stays: the tile asks. */
  open: boolean;
}

/** The scanner's `unknown` is no type. */
function known(docType: string | null | undefined): string | undefined {
  return docType && docType !== 'unknown' ? docType : undefined;
}

/**
 * The type a document is shown under, in this order: the type of its stored values (typed or confirmed); the person's own
 * choice (`placedType`); the tile it was added to; the type read. A file added without a tile goes where it was recognised.
 */
export function placeOf(doc: DocItem): DocumentPlace {
  const read = known(doc.docType);
  const tile = known(doc.typeHint);
  if (doc.typed || doc.confirmed) return { docType: read ?? tile, open: false };
  const placed = known(doc.placedType);
  if (placed) return withRead(placed, read, false);
  if (tile && tile !== OTHER) return withRead(tile, read, true);
  return { docType: read ?? tile, open: false };
}

function withRead(docType: string, read: string | undefined, ask: boolean): DocumentPlace {
  if (!read || read === docType) return { docType, open: false };
  return { docType, readType: read, open: ask };
}

/**
 * The state of a tile whose document was scanned, once its place is known. `sort`: read as another type, the person
 * decides. `kept`: the return takes nothing from this type, the document is only kept. `type`: the document is not what
 * the scan took it for, so its values are typed.
 */
export function placedState(
  state: TileState,
  doc: DocItem,
  place: DocumentPlace,
  onlyKept: ReadonlySet<string> | undefined,
): TileState {
  const unread = state === 'failed' && doc.status === 'unknown';
  if (state !== 'check' && !unread) return state;
  if (place.open) return 'sort';
  const kept = place.docType !== undefined && onlyKept?.has(place.docType) === true;
  if (doc.outsideReturn === true || kept) return 'kept';
  if (place.readType !== undefined || (unread && known(doc.placedType))) return 'type';
  return state;
}

/** Where "Move it" takes a document read as another type: to that type's tile, or to the documents kept beside the return. */
export type MoveTo = 'tile' | 'others';

export function moveTarget(
  required: readonly Pick<RequiredDoc, 'docType'>[],
  readType: string,
): MoveTo {
  const listed = readType !== OTHER && required.some((r) => r.docType === readType);
  return listed ? 'tile' : 'others';
}
