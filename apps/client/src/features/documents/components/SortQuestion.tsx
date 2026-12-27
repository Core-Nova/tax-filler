import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { type Tile, fill } from '../../../documents/logic';
import type { MoveTo } from '../../../documents/placement';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { codeOf } from '../model/uploadErrors';

interface SortQuestionProps {
  tile: Tile;
  /** The tile's name as shown. */
  title: string;
  /** The name of the type that was read; undefined when nobody knows it. */
  read: string | undefined;
  moveTo: MoveTo;
  /** Files the document under a type; a rejection shows its reason here. */
  onPlace: (docType: string, moved: boolean) => Promise<void>;
}

/** The words of "Move it": the tile it goes to, the other documents, or the same place under its right name. */
function useMoveLabel({ tile, read, moveTo }: SortQuestionProps): string {
  const { t } = useI18n();
  if (read && moveTo === 'tile') return fill(t('doctype.sort.move'), { read });
  if (read && tile.section === 'extra') return fill(t('doctype.sort.rename'), { read });
  return t('doctype.sort.moveOthers');
}

/**
 * Under a tile whose document was read as another type (TX21): what it looks like, in one sentence, and the two answers.
 * The document stays where the person put it until they answer, and also when they never do.
 */
export function SortQuestion(props: Readonly<SortQuestionProps>) {
  const { tile, title, read, onPlace } = props;
  const { t, errorText } = useI18n();
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const id = `tile-${tile.key}-sort`;
  const { docType, readType } = tile;

  const answer = useCallback(
    (type: string, moved: boolean) => {
      if (busy) return;
      setBusy(true);
      setError(undefined);
      onPlace(type, moved)
        .catch((e: unknown) => {
          setError(codeOf(e));
        })
        .finally(() => {
          setBusy(false);
        });
    },
    [busy, onPlace],
  );
  const moveLabel = useMoveLabel(props);
  if (!readType) return null;
  return (
    <View
      testID={id}
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.card,
        backgroundColor: colors.brandTint,
      }}
    >
      <Text aria-live="polite">
        {read
          ? fill(t('doctype.sort.seen'), { read, tile: title })
          : fill(t('doctype.sort.seenUnnamed'), { tile: title })}
      </Text>
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID={`${id}-error`}>
          {errorText(error)}
        </Text>
      ) : null}
      <SecondaryButton
        testID={`${id}-move`}
        label={moveLabel}
        disabled={busy}
        onPress={() => {
          answer(readType, true);
        }}
      />
      <LinkButton
        testID={`${id}-keep`}
        label={t('doctype.sort.keep')}
        accessibilityLabel={fill(t('doctype.sort.keepLabel'), { tile: title })}
        onPress={() => {
          answer(docType, false);
        }}
      />
    </View>
  );
}
