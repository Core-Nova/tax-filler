import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { SecondaryButton, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { canPrint, printHide, printPage, printThePage } from '../../../../web/print';
import { Fact } from '../../accounting/components/Parts';
import { isZero, plainAmount } from '../../accounting/model/amounts';
import { monthLabel } from '../../accounting/model/months';
import { Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { usePayrollApi } from '../hooks/usePayroll';
import type {
  ComputedCivil,
  ComputedPay,
  ContributionLine,
  IncomeTax,
  PayLine,
  Payslip,
  PayslipDetail,
  PayrollLayout,
} from '../model/types';
import { Hint, useCodeName, useMoney } from './PayrollParts';
import { EngineNotes, FindingRow } from './RunChecks';
import { AmountLine } from './Totals';

/** One line of a payslip: what it is, how much, from what it was made, and why. */
function ExplainedLine({
  name,
  amount,
  how,
  why,
  legalRef,
  testID,
}: Readonly<{
  name: string;
  amount: string;
  how: string;
  why: string | null;
  legalRef: string | null;
  testID: string;
}>) {
  const colors = useColors();
  return (
    <View
      testID={testID}
      style={{
        gap: space.xs,
        paddingVertical: space.sm,
        borderTopWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <AmountLine label={name} amount={amount} />
      {how ? <Text variant="caption">{how}</Text> : null}
      {why || legalRef ? <Hint>{[why, legalRef].filter(Boolean).join(' ')}</Hint> : null}
    </View>
  );
}

type Money = (amount: string) => string;

function PayLines({ lines, money }: Readonly<{ lines: PayLine[]; money: Money }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <Section id="payroll-slip-pay" title={copyOf('firm.payroll.slip.pay')}>
      {lines.map((line, i) => {
        const how = [
          line.days === null ? '' : copyOf('firm.payroll.slip.days', { n: String(line.days) }),
          line.base ? copyOf('firm.payroll.slip.base', { amount: money(line.base) }) : '',
          line.percent ? `${plainAmount(line.percent, lang)} %` : '',
          line.paid ? '' : copyOf('firm.payroll.slip.notPaid'),
          line.insurable ? '' : copyOf('firm.payroll.slip.notInsurable'),
          line.taxable ? '' : copyOf('firm.payroll.slip.notTaxable'),
        ];
        return (
          <ExplainedLine
            key={`${line.kind}-${String(i)}`}
            testID={`payroll-line-${line.kind}`}
            name={line.name[lang]}
            amount={money(line.amount)}
            how={how.filter(Boolean).join(' · ')}
            why={line.explanation?.[lang] ?? null}
            legalRef={line.legalRef}
          />
        );
      })}
    </Section>
  );
}

/** The contributions by fund, with the share of the person and of the employer. */
function Contributions({ lines, money }: Readonly<{ lines: ContributionLine[]; money: Money }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  if (lines.length === 0) return null;
  return (
    <Section id="payroll-slip-contributions" title={copyOf('firm.payroll.slip.contributions')}>
      {lines.map((line) => (
        <ExplainedLine
          key={line.kind}
          testID={`payroll-contribution-${line.kind}`}
          name={line.name[lang]}
          amount={money(line.employee)}
          how={copyOf('firm.payroll.slip.shares', {
            base: money(line.base),
            own: plainAmount(line.employeePercent, lang),
            theirs: plainAmount(line.employerPercent, lang),
            employer: money(line.employer),
          })}
          why={line.explanation[lang]}
          legalRef={line.legalRef}
        />
      ))}
    </Section>
  );
}

function TaxLines({ tax, money }: Readonly<{ tax: IncomeTax; money: Money }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <Section id="payroll-slip-tax" title={copyOf('firm.payroll.slip.tax')}>
      {(['taxable', 'contributions', 'relief', 'base'] as const)
        .filter((name) => name !== 'relief' || !isZero(tax.relief))
        .map((name) => (
          <AmountLine
            key={name}
            label={copyOf(`firm.payroll.slip.tax.${name}`)}
            amount={money(tax[name])}
          />
        ))}
      <ExplainedLine
        testID="payroll-tax-line"
        name={copyOf('firm.payroll.slip.tax.amount', { percent: plainAmount(tax.percent, lang) })}
        amount={money(tax.amount)}
        how={
          tax.withheld === tax.amount
            ? ''
            : copyOf('firm.payroll.slip.tax.withheld', { amount: money(tax.withheld) })
        }
        why={tax.explanation[lang]}
        legalRef={tax.legalRef}
      />
    </Section>
  );
}

const REASONS = ['PAY', 'FLOOR', 'CAP', 'NONE'];

function InsurableIncome({ pay, money }: Readonly<{ pay: ComputedPay; money: Money }>) {
  const copyOf = useCopy();
  const { insurable } = pay;
  // accounting-service answers codes in lower case
  const given = insurable.reason.toUpperCase();
  const known = REASONS.includes(given) ? given : 'PAY';
  const outside = insurable.outsideFloor ?? '0.00';
  const reason = known === 'FLOOR' && !isZero(outside) ? 'FLOOR_PLUS' : known;
  return (
    <Section id="payroll-slip-insurable" title={copyOf('firm.payroll.slip.insurable')}>
      <AmountLine
        testID="payroll-insurable"
        label={copyOf('firm.payroll.slip.insurable')}
        amount={money(insurable.amount)}
        strong
      />
      <Hint testID="payroll-insurable-why">
        {copyOf(`firm.payroll.slip.insurable.${reason}`, {
          pay: money(insurable.pay),
          outside: money(outside),
          floor: money(insurable.floor),
          cap: money(insurable.capLeft),
        })}
      </Hint>
    </Section>
  );
}

const TOTALS = [
  'gross',
  'employeeContributions',
  'tax',
  'deductions',
  'nonTaxable',
  'net',
  'employerContributions',
  'employerCost',
] as const;

function EmploymentSlip({
  slip,
  pay,
  money,
  layout,
}: Readonly<{ slip: Payslip; pay: ComputedPay; money: Money; layout: PayrollLayout | null }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const codeName = useCodeName();
  return (
    <>
      <Section id="payroll-slip-days" title={copyOf('firm.payroll.slip.time')}>
        <Fact
          label={copyOf('firm.payroll.slip.worked')}
          value={copyOf('firm.payroll.slip.workedOf', {
            n: String(pay.days.worked),
            of: String(pay.days.contract),
          })}
        />
        {slip.absences.map((a, i) => (
          <Fact
            key={`${a.kind}-${String(i)}`}
            label={codeName(layout?.absences, a.kind)}
            value={copyOf('firm.payroll.slip.days', { n: String(a.days) })}
          />
        ))}
        {slip.parts.length > 1
          ? slip.parts.map((p) => (
              <Fact
                key={p.from}
                label={copyOf('firm.vat.profile.between', {
                  from: formatDate(p.from, lang),
                  to: formatDate(p.to, lang),
                })}
                value={copyOf('firm.payroll.slip.part', {
                  pay: money(p.basicPay),
                  n: String(p.workedDays),
                })}
              />
            ))
          : null}
      </Section>
      <PayLines lines={pay.lines} money={money} />
      <InsurableIncome pay={pay} money={money} />
      <Contributions lines={pay.contributions} money={money} />
      <TaxLines tax={pay.tax} money={money} />
      <Section id="payroll-slip-totals" title={copyOf('firm.payroll.slip.totals')}>
        {TOTALS.map((name) => (
          <AmountLine
            key={name}
            testID={`payroll-slip-${name}`}
            label={copyOf(`firm.payroll.totals.${name}`)}
            amount={money(pay.totals[name])}
            strong={name === 'net'}
          />
        ))}
      </Section>
    </>
  );
}

const INSURANCE = ['INSURED', 'BELOW_MINIMUM_WAGE', 'SELF_INSURED', 'CAP_REACHED'];

function CivilSlip({ civil, money }: Readonly<{ civil: ComputedCivil; money: Money }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <>
      <Section id="payroll-slip-income" title={copyOf('firm.payroll.slip.civil')}>
        <AmountLine label={copyOf('firm.payroll.slip.civil.income')} amount={money(civil.income)} />
        <AmountLine
          label={copyOf('firm.payroll.slip.civil.expenses', {
            percent: plainAmount(civil.expensePercent, lang),
          })}
          amount={money(civil.expenses)}
        />
        <AmountLine label={copyOf('firm.payroll.slip.insurable')} amount={money(civil.insurable)} />
        {INSURANCE.includes(civil.insurance.toUpperCase()) ? (
          <Hint testID="payroll-civil-why">
            {copyOf(`firm.payroll.slip.civil.${civil.insurance.toUpperCase()}`)}
          </Hint>
        ) : null}
      </Section>
      <Contributions lines={civil.contributions} money={money} />
      <TaxLines tax={civil.tax} money={money} />
      <Section id="payroll-slip-totals" title={copyOf('firm.payroll.slip.totals')}>
        <AmountLine
          testID="payroll-slip-net"
          label={copyOf('firm.payroll.slip.civil.paidOut')}
          amount={money(civil.paidOut)}
          strong
        />
        <AmountLine
          label={copyOf('firm.payroll.totals.employerCost')}
          amount={money(civil.payerCost)}
        />
      </Section>
    </>
  );
}

function SlipBody({
  detail,
  month,
  layout,
}: Readonly<{ detail: PayslipDetail; month: string; layout: PayrollLayout | null }>) {
  const copyOf = useCopy();
  const { payslip: slip, currency, revision } = detail;
  const money = useMoney(currency);
  const { pay, civil } = slip;
  const notes = pay ?? civil;
  const findings = notes?.findings ?? [];
  return (
    <View {...printPage} style={{ gap: space.md }} testID="payroll-slip">
      <View style={{ gap: space.xs }}>
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.payroll.slip.title', { month: monthLabel(month), name: slip.personName })}
        </Text>
        <Text variant="label">
          {[
            slip.contractNumber
              ? copyOf('firm.payroll.contract.title', { number: slip.contractNumber })
              : copyOf(`firm.payroll.slip.kind.${slip.kind}`),
            slip.positionName,
            revision ? copyOf('firm.payroll.closes.n', { n: String(revision) }) : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <Hint>{copyOf('firm.payroll.slip.note')}</Hint>
      </View>
      {canPrint ? (
        <View {...printHide} style={{ flexDirection: 'row' }}>
          <SecondaryButton
            testID="payroll-slip-print"
            label={copyOf('firm.payroll.slip.print')}
            onPress={printThePage}
          />
        </View>
      ) : null}
      {findings.length ? (
        <View {...printHide} style={{ gap: space.sm }} testID="payroll-slip-findings">
          {findings.map((f, i) => (
            <FindingRow
              key={`${f.code}-${String(i)}`}
              finding={f}
              name=""
              layout={layout}
              onGo={null}
            />
          ))}
        </View>
      ) : null}
      {pay ? <EmploymentSlip slip={slip} pay={pay} money={money} layout={layout} /> : null}
      {civil ? <CivilSlip civil={civil} money={money} /> : null}
      {notes ? (
        <EngineNotes id="payroll-slip-notes" verify={notes.verify} notChecked={notes.notChecked} />
      ) : null}
    </View>
  );
}

/** One payslip: every line with what it was made from and why, ready to print. It is read when it is opened and not kept. */
export function PayslipView({
  runId,
  slipRef,
  revision,
  month,
  layout,
  loadKey,
}: Readonly<{
  runId: string;
  slipRef: string;
  revision: number | undefined;
  month: string;
  layout: PayrollLayout | null;
  loadKey: string;
}>): ReactNode {
  const api = usePayrollApi();
  const { state, reload } = useLoad(
    () => api.payslip(runId, slipRef, revision),
    `${runId}:${slipRef}:${loadKey}`,
  );
  return (
    <LoadGate load={state} onRetry={reload}>
      {(detail) => <SlipBody detail={detail} month={month} layout={layout} />}
    </LoadGate>
  );
}
