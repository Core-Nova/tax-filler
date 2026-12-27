import type { Tile } from '../../../documents/logic';

/** Why the picker is open: to add a document, or to file one under another type. */
export type TypeRequest = { mode: 'add' } | { mode: 'change'; tile: Tile };
