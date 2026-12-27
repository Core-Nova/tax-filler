import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../api/client';
import { fill, tileMore } from '../documents/logic';
import type { Tile, TileMore } from '../documents/logic';
import { useColors, useI18n } from '../providers';
import { radius, space } from '../theme/tokens';
import { DocumentTile } from './DocumentTile';
import { LinkButton, PrimaryButton, Text } from './ui';

interface RepeaterTileProps {
  tile: Tile;
  /** The name shown on the tile, already with its number and label ("Employer certificate 1: Acme"). */
  title: string;
  stateLabel: string;
  actionable: boolean;
  highlighted: boolean;
  /** Tap on the tile itself: capture, check the values, try again. */
  onPress: () => void;
  /** Edit of a document typed by hand. */
  onEdit: () => void;
  /** Resolves when the document is gone; a rejection shows its code under the tile. */
  onRemove: () => Promise<void>;
  /** Opens the picker of types for a document beside the return; left out where the types are not known (TX21). */
  onChangeType?: () => void;
}

function codeOf(e: unknown): string {
  return e instanceof ApiError ? e.code : 'generic';
}

/** The Remove question: asked in place, two plain answers, announced as an alert. */
function RemoveAsk({
  title,
  busy,
  error,
  testID,
  onYes,
  onNo,
}: {
  title: string;
  busy: boolean;
  error: string | undefined;
  testID: string;
  onYes: () => void;
  onNo: () => void;
}) {
  const colors = useColors();
  const { t, errorText } = useI18n();
  return (
    <View
      testID={`${testID}-remove-ask`}
      accessibilityRole="alert"
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.card,
        backgroundColor: colors.brandTint,
      }}
    >
      <Text>{fill(t('documents.removeAsk'), { title })}</Text>
      {error ? (
        <Text color={colors.error} testID={`${testID}-remove-error`}>
          {errorText(error)}
        </Text>
      ) : null}
      <PrimaryButton
        testID={`${testID}-remove-yes`}
        label={t('documents.removeYes')}
        loading={busy}
        onPress={onYes}
      />
      <LinkButton testID={`${testID}-remove-no`} label={t('documents.removeNo')} onPress={onNo} />
    </View>
  );
}

/** Edit, Change type and Remove under a tile, each named after the tile for screen readers. */
function MoreButtons({
  id,
  title,
  more,
  props,
  onAsk,
}: Readonly<{
  id: string;
  title: string;
  more: TileMore[];
  props: RepeaterTileProps;
  onAsk: () => void;
}>) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        columnGap: space.xl,
        paddingHorizontal: space.lg,
      }}
    >
      {more.includes('edit') ? (
        <LinkButton
          testID={`${id}-edit`}
          align="flex-start"
          label={t('documents.edit')}
          accessibilityLabel={fill(t('documents.editLabel'), { title })}
          onPress={props.onEdit}
        />
      ) : null}
      {more.includes('changeType') && props.onChangeType ? (
        <LinkButton
          testID={`${id}-change-type`}
          align="flex-start"
          label={t('doctype.change')}
          accessibilityLabel={fill(t('doctype.changeLabel'), { title })}
          onPress={props.onChangeType}
        />
      ) : null}
      <LinkButton
        testID={`${id}-remove`}
        align="flex-start"
        color={colors.error}
        label={t('documents.remove')}
        accessibilityLabel={fill(t('documents.removeLabel'), { title })}
        onPress={onAsk}
      />
    </View>
  );
}

/**
 * One document tile. A tile of a repeatable type (employer, sold property, donation) that holds a
 * document also offers Edit (typed by hand) and Remove, each named after the tile for screen readers.
 */
export function RepeaterTile(props: RepeaterTileProps) {
  const { tile, title, onRemove } = props;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const id = `tile-${tile.key}`;
  const more = tileMore(tile, props.onChangeType !== undefined);

  const remove = useCallback(() => {
    setBusy(true);
    setError(undefined);
    onRemove()
      .then(() => setAsking(false))
      .catch((e: unknown) => setError(codeOf(e)))
      .finally(() => setBusy(false));
  }, [onRemove]);

  return (
    <View style={{ gap: space.xs }}>
      <DocumentTile
        testID={id}
        title={title}
        state={tile.state}
        stateLabel={props.stateLabel}
        actionable={props.actionable}
        highlighted={props.highlighted}
        onPress={props.onPress}
      />
      {more.length > 0 && !asking ? (
        <MoreButtons
          id={id}
          title={title}
          more={more}
          props={props}
          onAsk={() => setAsking(true)}
        />
      ) : null}
      {asking ? (
        <RemoveAsk
          title={title}
          busy={busy}
          error={error}
          testID={id}
          onYes={remove}
          onNo={() => {
            setAsking(false);
            setError(undefined);
          }}
        />
      ) : null}
    </View>
  );
}
