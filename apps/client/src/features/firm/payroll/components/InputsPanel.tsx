import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, Tap, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { useShown } from '../../accounting/components/SimpleTable';
import { plainAmount } from '../../accounting/model/amounts';
import { canEdit } from '../../accounting/model/monthMoves';
import { useIsPhone } from '../../components/AreaTabs';
import { Caption, ChoiceRow } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { SideSheet } from '../../components/SideSheet';
import { useFirm } from '../../hooks/FirmProvider';
import { type InputSaver, useInputSaver } from '../hooks/useInputSaver';
import { usePayrollApi } from '../hooks/usePayroll';
import { PAYROLL_PERMISSIONS } from '../model/access';
import { type NumberName, usedKinds } from '../model/inputDraft';
import type { RunWork } from '../model/sections';
import type { ContractInput, PayrollLayout } from '../model/types';
import { InputForm } from './InputForm';
import { type InputColumn, InputTable } from './InputTable';
import { Hint, PayrollNoticeLine, useCodeName } from './PayrollParts';

const numberColumn = (name: NumberName, label: string): InputColumn => ({
  key: name,
  label,
  valueOf: (draft) => draft.numbers[name],
  put: (draft, value) => ({ ...draft, numbers: { ...draft.numbers, [name]: value } }),
});

const kindColumn = (part: 'items' | 'deductions', kind: string, label: string): InputColumn => ({
  key: `${part === 'items' ? 'item' : 'deduction'}:${kind}`,
  label,
  valueOf: (draft) => draft[part][kind] ?? '',
  put: (draft, value) => ({ ...draft, [part]: { ...draft[part], [kind]: value } }),
});

/** The kinds of one part with a column: those in use, and those the person added that belong to it. */
function columnKinds(
  part: 'items' | 'deductions',
  items: ContractInput[],
  layout: PayrollLayout | null,
  added: string[],
): string[] {
  const known = (part === 'items' ? layout?.payItems : layout?.deductions) ?? [];
  const mine = added.filter((kind) => known.some((c) => c.code === kind));
  return [...new Set([...usedKinds(items, part), ...mine])];
}

/** The columns of the table: days and overtime, every kind somebody has an amount of, and those the person added. */
function useColumns(items: ContractInput[], layout: PayrollLayout | null, added: string[]) {
  const copyOf = useCopy();
  const codeName = useCodeName();
  return useMemo(() => {
    const kindsOf = [items, layout, added] as const;
    return [
      numberColumn('daysWorked', copyOf('firm.payroll.inputs.daysWorked')),
      numberColumn('overtimeHours', copyOf('firm.payroll.inputs.overtimeHours')),
      ...columnKinds('items', ...kindsOf).map((k) =>
        kindColumn('items', k, codeName(layout?.payItems, k)),
      ),
      ...columnKinds('deductions', ...kindsOf).map((k) =>
        kindColumn('deductions', k, codeName(layout?.deductions, k)),
      ),
    ];
  }, [items, layout, added, copyOf, codeName]);
}

/** Adds a column for a pay item or a deduction nobody has yet. */
function AddColumn({
  layout,
  columns,
  onAdd,
}: Readonly<{
  layout: PayrollLayout | null;
  columns: InputColumn[];
  onAdd: (kind: string) => void;
}>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const shown = new Set(columns.map((c) => c.key.split(':')[1]));
  const rest = [...(layout?.payItems ?? []), ...(layout?.deductions ?? [])].filter(
    (c) => !shown.has(c.code),
  );
  if (rest.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row' }}>
        <ChipButton
          testID="payroll-column-add"
          label={copyOf('firm.payroll.inputs.column')}
          selected={open}
          onPress={() => {
            setOpen((now) => !now);
          }}
        />
      </View>
      {open ? (
        <>
          <Caption text={copyOf('firm.payroll.inputs.column.which')} />
          <ChoiceRow
            id="payroll-column"
            choices={rest.map((c) => ({ value: c.code, label: c.name[lang] }))}
            value=""
            onChange={(kind) => {
              onAdd(kind);
              setOpen(false);
            }}
          />
        </>
      ) : null}
    </View>
  );
}

/** One contract as a card: what is entered for it in one line; pressed, it opens the form. */
function InputCard({
  item,
  layout,
  onOpen,
}: Readonly<{
  item: ContractInput;
  layout: PayrollLayout | null;
  onOpen: (item: ContractInput) => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const codeName = useCodeName();
  const { items = [], deductions = [], daysWorked, overtimeHours } = item.input;
  const lines = [
    ...Object.entries({ daysWorked, overtimeHours }).flatMap(([name, value]) =>
      value ? [[copyOf(`firm.payroll.inputs.${name}`), String(value)].join(': ')] : [],
    ),
    ...items.map((i) => `${codeName(layout?.payItems, i.kind)}: ${plainAmount(i.amount, lang)}`),
    ...deductions.map(
      (d) => `${codeName(layout?.deductions, d.kind)}: ${plainAmount(d.amount, lang)}`,
    ),
  ];
  return (
    <Tap
      testID={`payroll-input-open-${item.contractId}`}
      accessibilityRole="button"
      onPress={() => {
        onOpen(item);
      }}
      style={{
        paddingVertical: space.md,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <Text variant="label" color={colors.brand}>
        {`${item.personName} · ${item.contractNumber} `}
      </Text>
      <Text variant="caption">
        {lines.length > 0 ? lines.join(' · ') : copyOf('firm.payroll.inputs.none')}
      </Text>
    </Tap>
  );
}

function InputCards({
  items,
  layout,
  onOpen,
}: Readonly<{
  items: ContractInput[];
  layout: PayrollLayout | null;
  onOpen: (item: ContractInput) => void;
}>) {
  const { shown, more } = useShown(items, 'payroll-inputs-more');
  return (
    <View testID="payroll-input-cards" style={{ gap: space.sm }}>
      {shown.map((item) => (
        <InputCard key={item.contractId} item={item} layout={layout} onOpen={onOpen} />
      ))}
      {more}
    </View>
  );
}

function Inputs({
  items,
  work,
  saver,
}: Readonly<{ items: ContractInput[]; work: RunWork; saver: InputSaver }>) {
  const copyOf = useCopy();
  const phone = useIsPhone();
  const { me } = useFirm();
  const { layout } = work;
  const editable = canEdit(work.view.run, me, PAYROLL_PERMISSIONS);
  const [added, setAdded] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const columns = useColumns(items, layout, added);
  const open = items.find((i) => i.contractId === openId);
  const show = useCallback((item: ContractInput) => {
    setOpenId(item.contractId);
  }, []);
  const close = useCallback(() => {
    setOpenId(null);
  }, []);
  const form = open ? (
    <InputForm
      key={open.contractId}
      item={open}
      layout={layout}
      editable={editable}
      saver={saver}
      onSaved={close}
    />
  ) : null;
  if (phone && form) {
    return (
      <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
        <LinkButton
          align="flex-start"
          testID="payroll-input-back"
          label={copyOf('firm.payroll.people.back')}
          onPress={close}
        />
        <Text variant="answer">{open?.personName}</Text>
        {form}
      </ScrollView>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
        <Hint>{copyOf('firm.payroll.inputs.note')}</Hint>
        <PayrollNoticeLine
          notice={saver.notice}
          onReload={work.reload}
          testID="payroll-inputs-notice"
        />
        {items.length === 0 ? (
          <Text testID="payroll-inputs-empty">{copyOf('firm.payroll.inputs.empty')}</Text>
        ) : null}
        {items.length > 0 && editable && !phone ? (
          <>
            <AddColumn
              layout={layout}
              columns={columns}
              onAdd={(kind) => {
                setAdded((now) => [...now, kind]);
              }}
            />
            <InputTable items={items} columns={columns} saver={saver} onOpen={show} />
          </>
        ) : (
          <InputCards items={items} layout={layout} onOpen={show} />
        )}
      </ScrollView>
      {form && open ? (
        <SideSheet
          testID="payroll-input-sheet"
          title={open.personName}
          tabs={null}
          onClose={close}
          focusKey={open.contractId}
        >
          {form}
        </SideSheet>
      ) : null}
    </View>
  );
}

/** The numbers of the month for every contract: a keyboard table on a wide screen, cards on a phone or in a locked month. */
export function InputsPanel({ work }: Readonly<{ work: RunWork }>) {
  const api = usePayrollApi();
  const { view, stamp, reload: readMonth } = work;
  const { id, version } = view.run;
  const { state, reload } = useLoad(() => api.inputs(id), id);
  const seen = useRef(stamp);
  // the month was read again: read the numbers too, without taking the rows off the screen
  useEffect(() => {
    if (seen.current === stamp) return;
    seen.current = stamp;
    reload();
  }, [stamp, reload]);
  const saver = useInputSaver(id, version, readMonth);
  return (
    <LoadGate load={state} onRetry={reload}>
      {({ items }) => <Inputs items={items} work={work} saver={saver} />}
    </LoadGate>
  );
}
