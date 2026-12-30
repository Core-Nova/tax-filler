import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, SecondaryButton, Tap, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { formatMoney } from '../../../finish';
import { Section } from '../../components/FileParts';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { fire } from '../../accounting/hooks/useCalls';
import { useVatCalls } from '../hooks/useVatCalls';
import { filledAmounts, parseAmount, plainAmount } from '../../accounting/model/amounts';
import { monthLabel, parseMonth } from '../../accounting/model/months';
import { outcomeLine } from '../model/months';
import { groupedCells } from '../model/returnCells';
import type {
  Amounts,
  VatLayout,
  VatMonthView,
  VatOutcome,
  VatPeriod,
  VatReturnCell,
} from '../model/types';
import { Remark } from '../../accounting/components/Parts';
import { VatNoticeLine } from './VatParts';

/** Room for the two digits of a cell, so that the names under each other start at one line. */
const CELL_NUMBER_WIDTH = 24;

/** The result in one sentence with its amount, as the first thing to read. */
export function OutcomeLine({
  outcome,
  currency,
}: Readonly<{ outcome: VatOutcome; currency: string }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { key, amount } = outcomeLine(outcome);
  return (
    <Text variant="answer" testID="vat-outcome">
      {copyOf(key, { amount: amount ? formatMoney(amount, currency, lang) : '' })}
    </Text>
  );
}

/** One cell of the return: number, name and amount; pressed, it says where the amount comes from. */
function CellRow({ cell, currency }: Readonly<{ cell: VatReturnCell; currency: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopWidth: stroke.hairline, borderColor: colors.border }}>
      <Tap
        testID={`vat-cell-${cell.cell}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => {
          setOpen((now) => !now);
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingVertical: space.xs,
        }}
      >
        <Text
          variant="label"
          color={colors.textSecondary}
          style={{ minWidth: CELL_NUMBER_WIDTH }}
        >{`${cell.cell} `}</Text>
        <View style={{ flex: 1 }}>
          <Text variant="label">{`${cell.name[lang]} `}</Text>
          {cell.entered || cell.verify ? (
            <Text variant="caption" color={cell.verify ? colors.warning : colors.textSecondary}>
              {`${copyOf(cell.verify ? 'firm.vat.verify.cell' : 'firm.vat.cell.entered')} `}
            </Text>
          ) : null}
        </View>
        <Text variant="label" testID={`vat-cell-amount-${cell.cell}`}>
          {plainAmount(cell.amount, lang)}
        </Text>
        <Text variant="label" color={colors.brand} aria-hidden>
          {open ? '▾' : '▸'}
        </Text>
      </Tap>
      {open ? (
        <View style={{ paddingBottom: space.sm }} testID={`vat-cell-why-${cell.cell}`}>
          <Text variant="caption" color={colors.textSecondary}>
            {cell.explanation[lang]}
          </Text>
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.vat.cell.currency', { currency })}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** What is typed so far, or the word that says which field is not an amount. */
function amountsOf(typed: Amounts): Amounts | string {
  const read = Object.entries(typed).map(([cell, text]) => [cell, parseAmount(text)] as const);
  const wrong = read.find(([, amount]) => amount === null);
  return wrong
    ? wrong[0]
    : filledAmounts(Object.fromEntries(read.map(([cell, amount]) => [cell, amount ?? ''])));
}

/** A merge patch keeps the cells it does not name, so a cleared one goes as null. */
const patchOfCells = (before: Amounts, after: Amounts): Record<string, string> =>
  Object.fromEntries([
    ...Object.keys(before).map((cell) => [cell, null]),
    ...Object.entries(after),
  ]) as Record<string, string>;

/**
 * The numbers a person decides: the cells the rule pack leaves to them (the coefficient, a refund route) and the credit
 * brought from the month before.
 */
function EnteredCells({
  period,
  layout,
  editable,
  onChanged,
}: Readonly<{
  period: VatPeriod;
  layout: VatLayout;
  editable: boolean;
  onChanged: () => void;
}>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const calls = useVatCalls();
  const { run } = calls;
  const { enteredCells, carriedCredit, carriedCreditMonth } = period.data;
  const [typed, setTyped] = useState<Amounts>(() => ({ ...enteredCells }));
  const [credit, setCredit] = useState(carriedCredit ?? '');
  const [from, setFrom] = useState(carriedCreditMonth ? monthLabel(carriedCreditMonth) : '');
  const [wrong, setWrong] = useState('');
  const save = useCallback(async () => {
    const cells = amountsOf(typed);
    const carried = parseAmount(credit);
    if (typeof cells === 'string' || carried === null) {
      setWrong(typeof cells === 'string' ? cells : 'credit');
      return;
    }
    const month = from.trim() === '' ? null : parseMonth(from);
    if (from.trim() !== '' && (month === null || month >= period.data.period)) {
      setWrong('creditMonth');
      return;
    }
    setWrong('');
    const patch = {
      enteredCells: patchOfCells(enteredCells, cells),
      carriedCredit: carried === '' ? null : carried,
      carriedCreditMonth: carried === '' ? null : month,
    };
    const done = await run(() => api.editPeriod(period.id, patch, period.version));
    if (done) onChanged();
  }, [typed, credit, from, enteredCells, run, api, period, onChanged]);
  const problem = { error: copyOf('firm.vat.wrong.amount') };
  return (
    <Section
      id="vat-entered"
      title={copyOf('firm.vat.entered.title')}
      note={copyOf(editable ? 'firm.vat.entered.note' : 'firm.vat.entry.locked')}
    >
      {layout.cells
        .filter((c) => c.entered)
        .map((c) => (
          <Field
            key={c.cell}
            testID={`vat-entered-${c.cell}`}
            label={`${c.cell} · ${c.name[lang]}`}
            hint={c.explanation[lang]}
            value={typed[c.cell] ?? ''}
            editable={editable}
            onChangeText={(value) => {
              setTyped((now) => ({ ...now, [c.cell]: value }));
            }}
            {...(wrong === c.cell ? problem : {})}
          />
        ))}
      <Field
        testID="vat-entered-credit"
        label={copyOf('firm.vat.entered.credit')}
        hint={copyOf('firm.vat.entered.credit.hint')}
        value={credit}
        editable={editable}
        onChangeText={setCredit}
        {...(wrong === 'credit' ? problem : {})}
      />
      <Field
        testID="vat-entered-credit-month"
        label={copyOf('firm.vat.entered.creditMonth')}
        hint={copyOf('firm.vat.entered.creditMonth.hint')}
        value={from}
        editable={editable}
        onChangeText={setFrom}
        {...(wrong === 'creditMonth' ? { error: copyOf('firm.vat.wrong.creditMonth') } : {})}
      />
      {editable ? (
        <SecondaryButton
          testID="vat-entered-save"
          label={copyOf('firm.vat.entered.save')}
          disabled={calls.busy}
          onPress={() => {
            fire(save());
          }}
        />
      ) : null}
      <VatNoticeLine notice={calls.notice} onReload={onChanged} testID="vat-entered-notice" />
    </Section>
  );
}

/** The return as tax-engine computed it, in the parts of the official form; nothing here is computed by the client. */
export function ReturnPanel({
  view,
  layout,
  editable,
  onChanged,
}: Readonly<{
  view: VatMonthView;
  layout: VatLayout;
  editable: boolean;
  onChanged: () => void;
}>) {
  const copyOf = useCopy();
  const { period } = view;
  const result = view.return;
  return (
    <View style={{ gap: space.md }} testID="vat-return">
      {result ? (
        <>
          <Remark tone={result.blocked ? 'warning' : 'info'}>
            <OutcomeLine outcome={result.outcome} currency={result.currency} />
            <Text variant="label" testID="vat-return-state">
              {copyOf(result.blocked ? 'firm.vat.return.blocked' : 'firm.vat.return.ready')}
            </Text>
            <Text variant="caption">
              {copyOf('firm.vat.return.pack', { version: result.packVersion })}
            </Text>
          </Remark>
          {groupedCells(result.cells).map(({ group, cells }) => (
            <Section
              key={group}
              id={`vat-return-${group}`}
              title={copyOf(`firm.vat.return.${group}`)}
              note={copyOf('firm.vat.return.why')}
            >
              <View>
                {cells.map((cell) => (
                  <CellRow key={cell.cell} cell={cell} currency={result.currency} />
                ))}
              </View>
            </Section>
          ))}
        </>
      ) : (
        <Remark tone="warning" testID="vat-return-none">
          <Text>
            {copyOf(view.engineProblem ? 'firm.vat.engine.failed' : 'firm.vat.return.none')}
          </Text>
        </Remark>
      )}
      <EnteredCells
        key={period.version}
        period={period}
        layout={layout}
        editable={editable}
        onChanged={onChanged}
      />
    </View>
  );
}

/** The VIES declaration of the month: whether one is due, and a line per partner. */
export function ViesPanel({ view }: Readonly<{ view: VatMonthView }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const result = view.return;
  if (!result) {
    return (
      <Remark tone="warning" testID="vat-vies-none">
        <Text>{copyOf('firm.vat.return.none')}</Text>
      </Remark>
    );
  }
  const sums = ['goods', 'triangular', 'services'] as const;
  return (
    <Section
      id="vat-vies"
      title={copyOf('firm.vat.section.vies')}
      note={copyOf(result.viesRequired ? 'firm.vat.vies.required' : 'firm.vat.vies.notRequired')}
    >
      {result.vies.length > 0 ? (
        <View role="table" aria-label={copyOf('firm.vat.section.vies')} testID="vat-vies-table">
          <View role="row" style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted }}>
            {['partner', ...sums].map((key) => (
              <View key={key} role="columnheader" style={{ flex: 1, padding: space.sm }}>
                <Text variant="caption">{copyOf(`firm.vat.vies.${key}`)}</Text>
              </View>
            ))}
          </View>
          {result.vies.map((line) => (
            <View
              key={line.number}
              role="row"
              style={{
                flexDirection: 'row',
                borderTopWidth: stroke.hairline,
                borderColor: colors.border,
              }}
            >
              <View role="cell" style={{ flex: 1, padding: space.sm }}>
                <Text variant="label">{line.partnerVatNumber}</Text>
              </View>
              {sums.map((key) => (
                <View key={key} role="cell" style={{ flex: 1, padding: space.sm }}>
                  <Text variant="label">{plainAmount(line[key], lang)}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </Section>
  );
}
