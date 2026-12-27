import { type ComponentRef, type RefObject, useCallback, useRef, useState } from 'react';
import { ScrollView, type TextInput, View } from 'react-native';
import { useAnnounce } from '../../../../components/announcer';
import { LinkButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors } from '../../../../providers';
import { size, space, stroke } from '../../../../theme/tokens';
import { useShown } from '../../accounting/components/SimpleTable';
import { Cell, RowInput } from '../../accounting/components/TableParts';
import { fire } from '../../accounting/hooks/useCalls';
import { ChipButton } from '../../components/FirmParts';
import type { InputSaver } from '../hooks/useInputSaver';
import {
  type InputDraft,
  type InputProblems,
  inputBody,
  inputDraft,
  inputProblems,
} from '../model/inputDraft';
import type { ContractInput } from '../model/types';

type InputRef = ComponentRef<typeof TextInput>;

/** One column of the table: a number of the month, a pay item or a deduction. */
export interface InputColumn {
  key: string;
  label: string;
  valueOf: (draft: InputDraft) => string;
  put: (draft: InputDraft, value: string) => InputDraft;
}

const WIDTH = { name: 220, value: 124, state: 160 } as const;

/** The fields of the table by row and column, so Enter can go to the same column of the next row. */
function useCells() {
  const cells = useRef(new Map<string, RefObject<InputRef | null>>());
  const refOf = useCallback((row: number, column: string) => {
    const key = `${String(row)}:${column}`;
    const known = cells.current.get(key);
    if (known) return known;
    const made: RefObject<InputRef | null> = { current: null };
    cells.current.set(key, made);
    return made;
  }, []);
  const focus = useCallback((row: number, column: string) => {
    cells.current.get(`${String(row)}:${column}`)?.current?.focus();
  }, []);
  return { refOf, focus };
}
type Cells = ReturnType<typeof useCells>;

interface RowProps {
  index: number;
  item: ContractInput;
  columns: InputColumn[];
  saver: InputSaver;
  cells: Cells;
  onOpen: (item: ContractInput) => void;
}

/** The numbers of one contract as typed; they are saved together, with what the table does not show kept. */
function useRow({ item, saver, index, cells }: Readonly<RowProps>) {
  const announce = useAnnounce();
  const copyOf = useCopy();
  const [draft, setDraft] = useState(() => inputDraft(item));
  const [problems, setProblems] = useState<InputProblems>({});
  const [changed, setChanged] = useState(false);
  const stored = JSON.stringify(item.input);
  const [seen, setSeen] = useState(stored);
  // the month was read again: the row follows what is stored, unless somebody is typing in it
  if (stored !== seen) {
    setSeen(stored);
    if (!changed) setDraft(inputDraft(item));
  }
  const put = useCallback((next: InputDraft) => {
    setDraft(next);
    setChanged(true);
  }, []);
  const save = useCallback(
    async (column: string) => {
      const found = inputProblems(draft);
      setProblems(found);
      if (Object.keys(found).length > 0) return;
      cells.focus(index + 1, column);
      if (!changed) return;
      setChanged(false);
      const saved = await saver.save(item.contractId, inputBody(draft));
      if (saved) announce(copyOf('firm.payroll.inputs.saved', { name: item.personName }));
      else setChanged(true);
    },
    [draft, changed, cells, index, saver, item, announce, copyOf],
  );
  return { draft, problems, changed, put, save };
}

function InputRow(props: Readonly<RowProps>) {
  const { index, item, columns, cells, onOpen } = props;
  const copyOf = useCopy();
  const colors = useColors();
  const row = useRow(props);
  const wrong = Object.keys(row.problems);
  return (
    <View
      style={{ borderBottomWidth: stroke.hairline, borderColor: colors.border }}
      testID={`payroll-input-row-${item.contractId}`}
    >
      <View role="row" style={{ flexDirection: 'row', minHeight: size.touchTarget }}>
        <Cell width={WIDTH.name}>
          <LinkButton
            align="flex-start"
            testID={`payroll-input-open-${item.contractId}`}
            label={item.personName}
            onPress={() => {
              onOpen(item);
            }}
          />
        </Cell>
        {columns.map((c) => (
          <Cell key={c.key} width={WIDTH.value} right>
            <RowInput
              right
              testID={`payroll-input-${c.key}-${item.contractId}`}
              label={`${item.personName}, ${item.contractNumber}, ${c.label}`}
              value={c.valueOf(row.draft)}
              wrong={c.key in row.problems}
              inputRef={cells.refOf(index, c.key)}
              onChange={(value) => {
                row.put(c.put(row.draft, value));
              }}
              onEnter={() => {
                fire(row.save(c.key));
              }}
            />
          </Cell>
        ))}
        <Cell width={WIDTH.state}>
          {row.changed ? (
            <ChipButton
              testID={`payroll-input-save-${item.contractId}`}
              label={copyOf('firm.payroll.save')}
              accessibilityLabel={copyOf('firm.payroll.inputs.saveOf', { name: item.personName })}
              onPress={() => {
                fire(row.save(columns[0]?.key ?? ''));
              }}
            />
          ) : (
            <Text variant="caption" color={colors.textSecondary}>
              {copyOf(item.entered ? 'firm.payroll.inputs.entered' : 'firm.payroll.inputs.none')}
            </Text>
          )}
        </Cell>
      </View>
      {wrong.length > 0 ? (
        <Text
          variant="caption"
          color={colors.error}
          accessibilityRole="alert"
          testID={`payroll-input-wrong-${item.contractId}`}
        >
          {copyOf(
            columns.some((c) => wrong.includes(c.key))
              ? 'firm.payroll.inputs.wrong'
              : 'firm.payroll.inputs.wrongInForm',
          )}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The numbers of the month from the keyboard: Tab goes to the next column, Enter saves the row and goes to the same column
 * of the next person. What a column does not show is in the form of the person, opened by the name.
 */
export function InputTable({
  items,
  columns,
  saver,
  onOpen,
}: Readonly<{
  items: ContractInput[];
  columns: InputColumn[];
  saver: InputSaver;
  onOpen: (item: ContractInput) => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const cells = useCells();
  const { shown, more } = useShown(items, 'payroll-inputs-more');
  return (
    <View style={{ gap: space.md }}>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.payroll.inputs.keys')}
      </Text>
      <ScrollView horizontal>
        <View
          role="table"
          aria-label={copyOf('firm.payroll.section.inputs')}
          testID="payroll-input-table"
        >
          <View
            role="row"
            style={{
              flexDirection: 'row',
              minHeight: size.minTapTarget,
              backgroundColor: colors.surfaceMuted,
            }}
          >
            <Cell width={WIDTH.name} role="columnheader">
              <Text variant="caption">{copyOf('firm.payroll.person')}</Text>
            </Cell>
            {columns.map((c) => (
              <Cell key={c.key} width={WIDTH.value} role="columnheader" right>
                <Text variant="caption">{c.label}</Text>
              </Cell>
            ))}
            <Cell width={WIDTH.state} role="columnheader">
              <Text variant="caption">{copyOf('firm.payroll.inputs.state')}</Text>
            </Cell>
          </View>
          {shown.map((item, index) => (
            <InputRow
              key={item.contractId}
              index={index}
              item={item}
              columns={columns}
              saver={saver}
              cells={cells}
              onOpen={onOpen}
            />
          ))}
        </View>
      </ScrollView>
      {more}
    </View>
  );
}
