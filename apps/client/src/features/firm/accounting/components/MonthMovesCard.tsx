import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { useFirm } from '../../hooks/FirmProvider';
import { parseDay } from '../model/days';
import {
  type MonthPermissions,
  type MovableMonth,
  type MoveInput,
  type MoveInputProblem,
  type MoveKey,
  type OfferedMove,
  moveInputProblem,
  movesOf,
} from '../model/monthMoves';
import type { CallNotice } from '../model/notices';
import type { Scope } from '../model/scope';
import { NoticeLine, Remark } from './Parts';

type OnMove = (move: OfferedMove, input: MoveInput) => void;

/** What a move asks for before it goes, by its key; a move that is not here goes at once. */
export type MoveFields = Partial<Record<MoveKey, string[]>>;

/** The workspace a move is made in, and what its moves ask for. */
interface Kind {
  scope: Scope;
  fields: MoveFields;
  /** Moves this kind of month does not have. */
  without?: MoveKey[];
}

/** The step before a move that asks for something: what it asks for, then the one button that does it. */
function MoveForm({
  kind: { scope, fields },
  move,
  busy,
  onMove,
  onCancel,
}: Readonly<{
  kind: Kind;
  move: OfferedMove;
  busy: boolean;
  onMove: OnMove;
  onCancel: () => void;
}>) {
  const copyOf = useCopy();
  const [input, setInput] = useState<MoveInput>({});
  const [problem, setProblem] = useState<MoveInputProblem | null>(null);
  const submit = useCallback(() => {
    const day = parseDay(input.filedOn ?? '');
    const found = moveInputProblem(move.key, input, day, sofiaDay(new Date()));
    setProblem(found);
    if (found) return;
    const filled = Object.entries({ ...input, ...(day ? { filedOn: day } : {}) })
      .map(([name, value]) => [name, value.trim()] as const)
      .filter(([, value]) => value !== '');
    onMove(move, Object.fromEntries(filled));
  }, [input, move, onMove]);
  return (
    <View style={{ gap: space.md }} testID={`${scope}-move-form-${move.key}`}>
      {(fields[move.key] ?? []).map((name) => (
        <Field
          key={name}
          testID={`${scope}-move-${name}`}
          label={copyOf(`firm.${scope}.move.field.${name}`)}
          hint={copyOf(`firm.${scope}.move.field.${name}.hint`)}
          value={input[name] ?? ''}
          autoComplete="off"
          onChangeText={(value) => {
            setInput((now) => ({ ...now, [name]: value }));
          }}
          onSubmitEditing={submit}
          {...(problem === name ? { error: copyOf(`firm.${scope}.move.field.${name}.wrong`) } : {})}
        />
      ))}
      <PrimaryButton
        testID={`${scope}-move-yes-${move.key}`}
        label={copyOf(`firm.${scope}.move.${move.key}`)}
        loading={busy}
        onPress={submit}
      />
      <LinkButton
        testID={`${scope}-move-cancel`}
        label={copyOf(`firm.${scope}.cancel`)}
        onPress={onCancel}
      />
    </View>
  );
}

/** One move: what happens, and its button, or why the member cannot do it now. */
function MoveRow({
  kind: { scope, fields },
  move,
  main,
  busy,
  onStart,
  onMove,
}: Readonly<{
  kind: Kind;
  move: OfferedMove;
  main: boolean;
  busy: boolean;
  onStart: (move: OfferedMove) => void;
  onMove: OnMove;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const label = copyOf(`firm.${scope}.move.${move.key}`);
  const what = copyOf(`firm.${scope}.move.${move.key}.what`);
  if (move.blocked) {
    return (
      <View style={{ gap: space.xs }} testID={`${scope}-move-blocked-${move.key}`}>
        <Text variant="label">{label}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf(`firm.${scope}.move.blocked.${move.blocked}`)}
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
          testID={`${scope}-move-${move.key}`}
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
          testID={`${scope}-move-${move.key}`}
          label={label}
          disabled={busy}
          onPress={() => {
            if (fields[move.key]) onStart(move);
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
export function MonthMovesCard({
  kind,
  month,
  permissions,
  busy,
  quiet = false,
  notice,
  wordOf,
  onMove,
  onReload,
}: Readonly<{
  kind: Kind;
  month: MovableMonth;
  permissions: MonthPermissions;
  busy: boolean;
  /** Something else comes first (a computation), so no move is the main button. */
  quiet?: boolean;
  notice: CallNotice | null;
  /** A code behind a refusal in words. */
  wordOf: (code: string, notice: CallNotice) => string;
  onMove: OnMove;
  onReload: () => void;
}>) {
  const { scope } = kind;
  const copyOf = useCopy();
  const { me } = useFirm();
  const [started, setStarted] = useState<OfferedMove | null>(null);
  const moves = movesOf(month, me, permissions, kind.without);
  const main = quiet ? undefined : moves.find((m) => !m.backwards && m.blocked === null)?.key;
  const open = started && moves.some((m) => m.key === started.key && !m.blocked) ? started : null;
  return (
    <Section id={`${scope}-moves`} title={copyOf(`firm.${scope}.move.title`)}>
      <Remark tone="info" testID={`${scope}-not-submitted`}>
        <Text variant="label">{copyOf(`firm.${scope}.notSubmitted`)}</Text>
      </Remark>
      {open ? (
        <MoveForm
          key={open.key}
          kind={kind}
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
              kind={kind}
              move={move}
              main={move.key === main}
              busy={busy}
              onStart={setStarted}
              onMove={onMove}
            />
          ))}
        </View>
      )}
      <NoticeLine
        notice={notice}
        wordOf={wordOf}
        onReload={onReload}
        testID={`${scope}-move-notice`}
      />
    </Section>
  );
}
