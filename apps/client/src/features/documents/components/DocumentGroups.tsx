import { type RefObject, useCallback } from 'react';
import { View } from 'react-native';
import { RepeaterTile } from '../../../components/RepeaterTile';
import { SecondaryButton, Text } from '../../../components/ui';
import {
  type Tile,
  fill,
  stateWords,
  tileAction,
  tileDisplayTitle,
  tileTitle,
} from '../../../documents/logic';
import type { MoveTo } from '../../../documents/placement';
import type { RequiredDoc } from '../../../documents/types';
import type { MessageKey } from '../../../i18n/messages';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { FocusSpots } from '../hooks/useScrollToFocus';
import type { Place } from '../hooks/usePlacement';
import type { TypeNames } from '../hooks/useTypeNames';
import type { TileGroup } from '../model/groups';
import { SortQuestion } from './SortQuestion';

export interface DocumentGroupsProps {
  groups: TileGroup[];
  /** The "Add another" buttons, by the section they belong to. */
  addMore: RequiredDoc[];
  /** `?focus=`: the tile to highlight. */
  focus: string | undefined;
  spots: RefObject<FocusSpots>;
  onPress: (tile: Tile, title: string) => void;
  onEdit: (tile: Tile, title: string) => void;
  onRemove: (documentId: string, title: string) => Promise<void>;
  onAddAnother: (docType: string, title: string) => void;
  /** The name of a type a document was read as. */
  names: TypeNames;
  /** Whether a type has a tile of its own in this return, or lies beside it. */
  moveTo: (docType: string) => MoveTo;
  onPlace: Place;
  /** Opens the picker for a document beside the return; left out without the registry of types. */
  onChangeType?: (tile: Tile) => void;
}

/** The question under a tile whose document was read as another type. */
function Sorting({
  tile,
  title,
  props,
}: Readonly<{ tile: Tile; title: string; props: DocumentGroupsProps }>) {
  const { t, lang } = useI18n();
  const { onPlace } = props;
  const readType = tile.readType ?? '';
  const name = props.names(readType);
  const read = name ? localText(name, lang) : undefined;
  const moveTo = props.moveTo(readType);
  const documentId = tile.doc?.documentId ?? '';
  const target = moveTo === 'tile' || tile.section === 'extra' ? read : undefined;
  const moved = fill(t('doctype.sort.moved'), { to: target ?? t('doctype.others.title') });
  const kept = fill(t('doctype.sort.kept'), { tile: title });
  const place = useCallback(
    (docType: string, isMove: boolean) => onPlace(documentId, docType, isMove ? moved : kept),
    [onPlace, documentId, moved, kept],
  );
  return <SortQuestion tile={tile} title={title} read={read} moveTo={moveTo} onPlace={place} />;
}

/** One tile with its words; a slow tile is also the "Try again" button. */
function DocumentTile({
  tile,
  hit,
  groupKey,
  index,
  props,
}: {
  tile: Tile;
  hit: boolean;
  groupKey: string;
  /** Position in the whole list from 0: the stable id for the phone flows, `document-tile-<index>`. */
  index: number;
  props: DocumentGroupsProps;
}) {
  const { t, lang } = useI18n();
  const { onChangeType } = props;
  const base = tileTitle(tile, lang, t('documents.other'));
  const title = tileDisplayTitle(base, tile);
  const stateWord = stateWords(tile, t(`tile.${tile.state}` as MessageKey));
  const words = tile.state === 'slow' ? `${stateWord}. ${t('common.tryAgain')}` : stateWord;
  return (
    <View
      testID={`document-tile-${index}`}
      style={{ gap: space.sm }}
      onLayout={
        hit
          ? (e) => {
              props.spots.current.tile = e.nativeEvent.layout.y;
              props.spots.current.groupKey = groupKey;
            }
          : undefined
      }
    >
      <RepeaterTile
        tile={tile}
        title={title}
        stateLabel={words}
        actionable={tileAction(tile.state) !== 'none'}
        highlighted={hit}
        onPress={() => props.onPress(tile, base)}
        onEdit={() => props.onEdit(tile, base)}
        onRemove={() => props.onRemove(tile.doc?.documentId ?? '', title)}
        {...(onChangeType
          ? {
              onChangeType: () => {
                onChangeType(tile);
              },
            }
          : {})}
      />
      {tile.state === 'sort' ? <Sorting tile={tile} title={title} props={props} /> : null}
    </View>
  );
}

/** How many tiles the groups before group [gi] hold. */
function tilesBefore(groups: TileGroup[], gi: number): number {
  return groups.slice(0, gi).reduce((sum, g) => sum + g.tiles.length, 0);
}

/** The sections of the documents page: their tiles and the "Add another" buttons. */
export function DocumentGroups(props: DocumentGroupsProps) {
  const colors = useColors();
  const { t, lang } = useI18n();
  return (
    <>
      {props.groups.map((g, gi) => (
        <View
          key={g.key}
          style={{ gap: space.md }}
          testID={`group-${g.key}`}
          onLayout={(e) => {
            props.spots.current.group[g.key] = e.nativeEvent.layout.y;
          }}
        >
          <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
            {t(g.title)}
          </Text>
          {g.tiles.map((tile, ti) => (
            <DocumentTile
              key={tile.key}
              index={tilesBefore(props.groups, gi) + ti}
              tile={tile}
              groupKey={g.key}
              props={props}
              hit={
                props.focus !== undefined &&
                (tile.docType === props.focus || tile.key === props.focus)
              }
            />
          ))}
          {props.addMore
            .filter((r) => (r.required ? 'required' : 'optional') === g.key)
            .map((r) => (
              <SecondaryButton
                key={r.docType}
                testID={`add-another-${r.docType}`}
                label={fill(t('documents.addAnother'), { title: localText(r.title, lang) })}
                onPress={() => props.onAddAnother(r.docType, localText(r.title, lang))}
              />
            ))}
        </View>
      ))}
    </>
  );
}
