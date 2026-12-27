import { useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Tap, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { Fact, Remark } from '../../accounting/components/Parts';
import { useShown } from '../../accounting/components/SimpleTable';
import { monthLabel } from '../../accounting/model/months';
import { Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { usePayrollApi } from '../hooks/usePayroll';
import { signed } from '../model/comparison';
import type { RunWork } from '../model/sections';
import type {
  Correction,
  Declaration1Row,
  Declaration6Column,
  DeclarationData,
  PayrollField,
  PayrollLayout,
} from '../model/types';
import { Hint, useCodeName, useMoney } from './PayrollParts';
import { EngineNotes, FindingRow } from './RunChecks';
import { AmountLine } from './Totals';

/** The fields in the order of the declaration, each with its number and name; one the rules do not name keeps its number. */
function orderedFields(fields: Record<string, string>, known: PayrollField[]): [string, string][] {
  const order = new Map(known.map((f, i) => [f.field, i]));
  return Object.entries(fields).sort(
    ([a], [b]) => (order.get(a) ?? known.length) - (order.get(b) ?? known.length),
  );
}

const fieldLabel = (field: string, known: PayrollField[], lang: 'bg' | 'en'): string =>
  [field, known.find((f) => f.field === field)?.name[lang]].filter(Boolean).join(' · ');

/** One person's row of declaration 1; opened, it shows every field with its number, to compare or to type elsewhere. */
function PersonRow({
  row,
  name,
  known,
}: Readonly<{ row: Declaration1Row; name: string; known: PayrollField[] }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const deleted = row.ref.endsWith(':deleted');
  return (
    <View style={{ borderTopWidth: stroke.hairline, borderColor: colors.border }}>
      <Tap
        testID={`payroll-d1-${row.ref}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => {
          setOpen((now) => !now);
        }}
        style={{ paddingVertical: space.md }}
      >
        <Text variant="label" color={colors.brand}>
          {`${open ? '▾' : '▸'} ${name || copyOf('firm.payroll.person')}${
            deleted ? ` · ${copyOf('firm.payroll.d1.deleted')}` : ''
          }`}
        </Text>
      </Tap>
      {open ? (
        <View
          style={{ gap: space.xs, paddingBottom: space.md }}
          testID={`payroll-d1-fields-${row.ref}`}
        >
          {orderedFields(row.fields, known).map(([field, value]) => (
            <Fact key={field} label={fieldLabel(field, known, lang)} value={value} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Declaration1({
  id,
  title,
  rows,
  names,
  layout,
}: Readonly<{
  id: string;
  title: string;
  rows: Declaration1Row[];
  names: Map<string, string>;
  layout: PayrollLayout | null;
}>) {
  const copyOf = useCopy();
  const { shown, more } = useShown(rows, `${id}-more`);
  return (
    <Section id={id} title={title} note={copyOf('firm.payroll.d1.note')}>
      {rows.length === 0 ? <Text>{copyOf('firm.payroll.d1.empty')}</Text> : null}
      {shown.map((row) => (
        <PersonRow
          key={row.ref}
          row={row}
          name={names.get(row.ref.replace(/:deleted$/, '')) ?? ''}
          known={layout?.declaration1 ?? []}
        />
      ))}
      {more}
    </Section>
  );
}

function Declaration6({
  columns,
  layout,
  currency,
}: Readonly<{ columns: Declaration6Column[]; layout: PayrollLayout | null; currency: string }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const codeName = useCodeName();
  const money = useMoney(currency);
  return (
    <Section
      id="payroll-d6"
      title={copyOf('firm.payroll.d6')}
      note={copyOf('firm.payroll.d6.note')}
    >
      {columns.length === 0 ? <Text>{copyOf('firm.payroll.d6.empty')}</Text> : null}
      {columns.map((c, i) => (
        <View
          key={`${c.paymentKind}-${c.period}-${String(i)}`}
          style={{ gap: space.xs, maxWidth: 560 }}
          testID={`payroll-d6-${c.paymentKind}`}
        >
          <Text variant="label" accessibilityRole="header" aria-level={3}>
            {`${c.paymentKind} – ${codeName(layout?.paymentKinds, c.paymentKind)}`}
          </Text>
          <Text variant="caption">
            {copyOf('firm.payroll.d6.when', {
              month: monthLabel(c.period),
              date: formatDate(c.date, lang),
            })}
          </Text>
          {Object.entries(c.amounts).map(([field, amount]) => (
            <AmountLine
              key={field}
              label={fieldLabel(field, layout?.declaration6 ?? [], lang)}
              amount={money(amount)}
            />
          ))}
        </View>
      ))}
    </Section>
  );
}

/** What differs from the month that was filed: whom to correct and how much more or less goes to each account. */
function CorrectionPart({
  correction,
  names,
  layout,
  currency,
}: Readonly<{
  correction: Correction;
  names: Map<string, string>;
  layout: PayrollLayout | null;
  currency: string;
}>) {
  const copyOf = useCopy();
  const money = useMoney(currency);
  const accounts = ['social', 'pension_funds', 'health', 'tax'];
  return (
    <>
      <Section
        id="payroll-correction"
        title={copyOf('firm.payroll.correction')}
        note={copyOf('firm.payroll.correction.note', { n: String(correction.ofRevision) })}
      >
        {correction.accounts
          .filter((a) => accounts.includes(a.account))
          .map((a) => (
            <View key={a.account} testID={`payroll-correction-${a.account}`}>
              <AmountLine
                label={copyOf(`firm.payroll.account.${a.account}`)}
                amount={signed(a.difference, money(a.difference))}
              />
              <Hint>
                {copyOf('firm.payroll.correction.from', {
                  filed: money(a.filed),
                  now: money(a.now),
                })}
              </Hint>
            </View>
          ))}
        {correction.findings.map((f, i) => (
          <FindingRow
            key={`${f.code}-${String(i)}`}
            finding={f}
            name={f.ref ? (names.get(f.ref) ?? '') : ''}
            layout={layout}
            onGo={null}
          />
        ))}
      </Section>
      <Declaration1
        id="payroll-correction-d1"
        title={copyOf('firm.payroll.correction.d1')}
        rows={correction.declaration1}
        names={names}
        layout={layout}
      />
      <EngineNotes id="payroll-correction-notes" verify={correction.verify} notChecked={[]} />
    </>
  );
}

function Declarations({ data, work }: Readonly<{ data: DeclarationData; work: RunWork }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { layout, view } = work;
  const { declarations: d, correction, revision } = data;
  const { currency } = d.pack;
  const names = new Map(view.payslips.map((p) => [p.ref, p.personName]));
  return (
    <View style={{ gap: space.md }}>
      <Remark tone="info" testID="payroll-no-file">
        <Text variant="label">{d.fileNote[lang]}</Text>
        <Text variant="label">{copyOf('firm.payroll.declarations.noFile')}</Text>
      </Remark>
      {revision ? (
        <Hint>{copyOf('firm.payroll.closes.reading', { n: String(revision) })}</Hint>
      ) : null}
      {correction ? (
        <CorrectionPart correction={correction} names={names} layout={layout} currency={currency} />
      ) : null}
      {d.findings.length > 0 ? (
        <Section id="payroll-d-findings" title={copyOf('firm.payroll.declarations.findings')}>
          {d.findings.map((f, i) => (
            <FindingRow
              key={`${f.code}-${String(i)}`}
              finding={f}
              name={f.ref ? (names.get(f.ref) ?? '') : ''}
              layout={layout}
              onGo={null}
            />
          ))}
        </Section>
      ) : null}
      <Declaration1
        id="payroll-d1"
        title={copyOf('firm.payroll.d1')}
        rows={d.declaration1}
        names={names}
        layout={layout}
      />
      <Declaration6 columns={d.declaration6} layout={layout} currency={currency} />
      <EngineNotes id="payroll-d-notes" verify={d.verify} notChecked={d.notChecked} />
    </View>
  );
}

/** Declarations 1 and 6 of the month as checked data. There is no file for the tax office, and the page says so first. */
export function DeclarationsPanel({ work }: Readonly<{ work: RunWork }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { view, place, stamp } = work;
  const { run } = view;
  const ready = run.data.computed !== null || run.data.closes > 0;
  if (!ready) {
    return <Text testID="payroll-declarations-none">{copyOf('firm.payroll.notComputed')}</Text>;
  }
  return (
    <DeclarationsOf
      key={`${run.id}:${String(place.revision ?? 0)}`}
      load={() => api.declarations(run.id, place.revision)}
      loadKey={String(stamp)}
      work={work}
    />
  );
}

function DeclarationsOf({
  load,
  loadKey,
  work,
}: Readonly<{ load: () => Promise<DeclarationData>; loadKey: string; work: RunWork }>) {
  const { state, reload } = useLoad(load, loadKey);
  return (
    <LoadGate load={state} onRetry={reload}>
      {(data) => <Declarations data={data} work={work} />}
    </LoadGate>
  );
}
