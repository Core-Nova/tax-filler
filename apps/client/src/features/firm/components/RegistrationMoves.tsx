import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { DangerButton } from '../../../components/buttons';
import { isDestructiveAction } from '../../../components/destructive';
import { Field, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { sofiaDay } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { useOutcomeCalls } from '../hooks/useOutcomeCalls';
import { type MoveInput, inputsOf, moveProblem, moveValues, movesOf } from '../model/registrations';
import type { SheetData } from '../model/sheetData';
import { Section } from './FileParts';
import { ChipButton } from './FirmParts';

interface MovesProps {
  record: RecordEnvelope;
  onAction: SheetData['onAction'];
  calls: ReturnType<typeof useOutcomeCalls>;
}

type Problem = ReturnType<typeof moveProblem>;

function InputField({
  input,
  value,
  problem,
  onChange,
}: Readonly<{
  input: MoveInput;
  value: string;
  problem: Problem;
  onChange: (value: string) => void;
}>) {
  const copyOf = useCopy();
  const label = copyOf(`firm.regs.input.${input.name}`);
  const optionalDay = input.kind === 'day' && !input.required;
  return (
    <Field
      testID={`regs-input-${input.name}`}
      label={label}
      {...(input.kind === 'day'
        ? {
            hint: copyOf(optionalDay ? 'firm.regs.hint.today' : 'firm.regs.hint.day'),
            autoCapitalize: 'none' as const,
          }
        : {})}
      value={value}
      onChangeText={onChange}
      {...(problem?.name === input.name
        ? { error: copyOf(`firm.regs.problem.${problem.code}`) }
        : {})}
    />
  );
}

/** The chosen move with what it asks for; a withdrawal says what it means and its button is red. */
function MoveForm({
  action,
  busy,
  onRun,
  onCancel,
}: Readonly<{
  action: RecordAction;
  busy: boolean;
  onRun: (values: Record<string, string>) => void;
  onCancel: () => void;
}>) {
  const copyOf = useCopy();
  const [values, setValues] = useState<Record<string, string>>({});
  const [shown, setShown] = useState(false);
  const inputs = inputsOf(action);
  const problem = moveProblem(inputs, values, sofiaDay(new Date()));
  const label = action.label ?? action.key;
  const danger = isDestructiveAction(action);
  const button = {
    testID: 'regs-move-confirm',
    label,
    disabled: busy,
    onPress: () => {
      setShown(true);
      if (problem === null) onRun(moveValues(values));
    },
  };
  return (
    <View style={{ gap: space.sm }} testID={`regs-move-form-${action.key}`}>
      <Text variant="label">{label}</Text>
      {danger ? <Text>{copyOf('firm.regs.withdraw.note')}</Text> : null}
      {inputs.map((input) => (
        <InputField
          key={input.name}
          input={input}
          value={values[input.name] ?? ''}
          problem={shown ? problem : null}
          onChange={(value) => {
            setValues((current) => ({ ...current, [input.name]: value }));
          }}
        />
      ))}
      {danger ? <DangerButton {...button} /> : <PrimaryButton {...button} />}
      <LinkButton testID="regs-move-cancel" label={copyOf('firm.regs.cancel')} onPress={onCancel} />
    </View>
  );
}

/** The next steps the service allows now: one that asks for nothing runs at once, the others open their fields. */
export function RegistrationMoves({ record, onAction, calls }: Readonly<MovesProps>) {
  const copyOf = useCopy();
  const colors = useColors();
  const [open, setOpen] = useState<string | null>(null);
  const moves = movesOf(record);
  const chosen = moves.find((m) => m.key === open);
  if (moves.length === 0) return null;
  return (
    <Section id="regs-moves" title={copyOf('firm.regs.moves')}>
      {chosen ? (
        <MoveForm
          key={chosen.key}
          action={chosen}
          busy={calls.busy}
          onRun={(values) => {
            calls.run(() => onAction(chosen, values, record.version));
          }}
          onCancel={() => {
            setOpen(null);
          }}
        />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {moves.map((move) => (
            <ChipButton
              key={move.key}
              testID={`regs-move-${move.key}`}
              label={move.label ?? move.key}
              disabled={calls.busy}
              onPress={() => {
                if (inputsOf(move).length > 0) setOpen(move.key);
                else calls.run(() => onAction(move, {}, record.version));
              }}
            />
          ))}
        </View>
      )}
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.regs.moves.note')}
      </Text>
    </Section>
  );
}
