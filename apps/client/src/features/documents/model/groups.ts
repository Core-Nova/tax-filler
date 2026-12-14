import type { Tile } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';

export interface TileGroup {
  key: 'required' | 'optional' | 'extra';
  title: MessageKey;
  tiles: Tile[];
}

/** The tiles in their three sections of the page, empty sections left out. */
export function tileGroups(tiles: Tile[]): TileGroup[] {
  const groups: TileGroup[] = [
    { key: 'required', title: 'documents.sectionRequired', tiles: [] },
    { key: 'optional', title: 'documents.sectionOptional', tiles: [] },
    { key: 'extra', title: 'documents.sectionOther', tiles: [] },
  ];
  for (const g of groups) g.tiles = tiles.filter((x) => x.section === g.key);
  return groups.filter((g) => g.tiles.length > 0);
}
