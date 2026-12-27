import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { isoDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { useFirm } from '../../hooks/FirmProvider';
import { parseDay } from '../model/entryDraft';
import {
  type MoveInput,
  type MoveInputProblem,
  type OfferedMove,
  moveInputProblem,
  offeredMoves,
} from '../model/moves';
import type { VatPeriod } from '../model/types';
import { Remark, VatNoticeLine } from './VatParts';
import type { VatNotice } from '../model/notices';

type OnMove = (move: OfferedMove, input: MoveInput) => void;

const FIELDS: Partial<Record<OfferedMove['key'], string[]>> = {
  close: ['declarantId'],
  file: ['incomingNumber', 'filedOn'],
};

/** The step before a move that asks for something: what it asks for, then the one button that does it. */
function MoveForm({
  move,
  busy,
  onMove,
  onCancel,
}: Readonly<{ move: OfferedMove; busy: boolean; onMove: OnMove; onCancel: () => void }>) {
  const copyOf = useCopy();
  const [input, setInput] = useState<MoveInput>({});
  const [problem, setProblem] = useState<MoveInputProblem | null>(null);
  const submit = useCallback(() => {
    const day = parseDay(input.filedOn ?? '');
    const found = moveInputProblem(move.key, input, day, isoDay(new Date()));
    setProblem(found);
    if (found) return;
    const filled = Object.entries({ ...input, ...(day ? { filedOn: day } : {}) })
      .map(([name, value]) => [name, value.trim()] as const)
      .filter(([, value]) => value !== '');
    onMove(move, Object.fromEntries(filled));
  }, [input, move, onMove]);
  return (
    <View style={{ gap: space.md }} testID={`vat-move-form-${move.key}`}>
      {(FIELDS[move.key] ?? []).map((name) => (
        <Field
          key={name}
          testID={`vat-move-${name}`}
          label={copyOf(`firm.vat.move.field.${name}`)}
          hint={copyOf(`firm.vat.move.field.${name}.hint`)}
          value={input[name] ?? ''}
          autoComplete="off"
          onChangeText={(value) => {
            setInput((now) => ({ ...now, [name]: value }));
          }}
          onSubmitEditing={submit}
          {...(problem === name ? { error: copyOf(`firm.vat.move.field.${name}.wrong`) } : {})}
        />
      ))}
      <PrimaryButton
        testID={`vat-move-yes-${move.key}`}
        label={copyOf(`firm.vat.move.${move.key}`)}
        loading={busy}
        onPress={submit}
      />
      <LinkButton testID="vat-move-cancel" label={copyOf('firm.vat.cancel')} onPress={onCancel} />
    </View>
  );
}

/** One move: what happens, and its button, or why the member cannot do it now. */
function MoveRow({
  move,
  main,
  busy,
  onStart,
  onMove,
}: Readonly<{
  move: OfferedMove;
  main: boolean;
  busy: boolean;
  onStart: (move: OfferedMove) => void;
  onMove: OnMove;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const label = copyOf(`firm.vat.move.${move.key}`);
  const what = copyOf(`firm.vat.move.${move.key}.what`);
  if (move.blocked) {
    return (
      <View style={{ gap: space.xs }} testID={`vat-move-blocked-${move.key}`}>
        <Text variant="label">{label}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf(`firm.vat.move.blocked.${move.blocked}`)}
        </Text>
      </View>
    );
  }
  const Button = main ? PrimaryButton : SecondaryButton;
  return (
    <View style={{ gap: space.xs }}>
      {move.backwards ? (
        <DangerAction
          compact
          testID={`vat-move-${move.key}`}
          label={label}
          message={what}
          busy={busy}
          disabled={busy}
          reasonRequired={move.key === 'reopen'}
          onConfirm={(reason) => {
            onMove(move, reason ? { reason } : {});
          }}
        />
      ) : (
        <Button
          testID={`vat-move-${move.key}`}
          label={label}
          disabled={busy}
          onPress={() => {
            if (FIELDS[move.key]) onStart(move);
            else onMove(move, {});
          }}
        />
      )}
      <Text variant="caption" color={colors.textSecondary}>
        {what}
      </Text>
    </View>
  );
}

/**
 * What can happen to the month now. The service says which moves are open to the member; the others stay visible with
 * the reason, so nobody looks for a button that is not theirs. Filing itself is done by a person at the authority.
 */
export function MovesCard({
  period,
  busy,
  notice,
  onMove,
  onReload,
}: Readonly<{
  period: VatPeriod;
  busy: boolean;
  notice: VatNotice | null;
  onMove: OnMove;
  onReload: () => void;
}>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const [started, setStarted] = useState<OfferedMove | null>(null);
  const moves = offeredMoves(period, me);
  const main = moves.find((m) => !m.backwards && m.blocked === null)?.key;
  const open = started && moves.some((m) => m.key === started.key && !m.blocked) ? started : null;
  return (
    <Section id="vat-moves" title={copyOf('firm.vat.move.title')}>
      <Remark tone="info" testID="vat-not-submitted">
        <Text variant="label">{copyOf('firm.vat.notSubmitted')}</Text>
      </Remark>
      {open ? (
        <MoveForm
          key={open.key}
          move={open}
          busy={busy}
          onMove={onMove}
          onCancel={() => {
            setStarted(null);
          }}
        />
      ) : (
        <View style={{ gap: space.lg }}>
          {moves.map((move) => (
            <MoveRow
              key={move.key}
              move={move}
              main={move.key === main}
              busy={busy}
              onStart={setStarted}
              onMove={onMove}
            />
          ))}
        </View>
      )}
      <VatNoticeLine notice={notice} onReload={onReload} testID="vat-move-notice" />
    </Section>
  );
}
