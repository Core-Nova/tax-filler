import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import {
  discountOf,
  holdsAml,
  moneyText,
  type PayDiscount,
  type ReturnSummary,
  type ReturnSummaryLine,
  type ReturnView,
} from '../model/returnSummary';

function Line({
  label,
  amount,
  currency,
  testID,
}: Readonly<{ label: string; amount: string; currency: string | null; testID?: string }>) {
  const { lang } = useI18n();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
      <Text>{label}</Text>
      <Text testID={testID}>{moneyText(amount, currency, lang)}</Text>
    </View>
  );
}

function Lines({
  title,
  lines,
  currency,
  id,
}: Readonly<{ title: string; lines: readonly ReturnSummaryLine[]; currency: string; id: string }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.xs }} testID={id}>
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {title}
      </Text>
      {lines.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('portal.rs.none')}</Text>
      ) : (
        lines.map((line, i) => (
          <Line
            key={`${line.kind ?? line.key ?? ''}-${String(i)}`}
            label={localText(line.label, lang) || line.kind || line.key || ''}
            amount={line.amount}
            currency={currency}
          />
        ))
      )}
    </View>
  );
}

const RESULT_KEY = {
  to_pay: 'portal.rs.result.to_pay',
  refund: 'portal.rs.result.refund',
  nothing: 'portal.rs.result.nothing',
} as const;

/** Income by kind, tax withheld, reliefs and the result, in the year's currency. */
export function SummaryCard({ summary }: Readonly<{ summary: ReturnSummary }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { result, currency } = summary;
  return (
    <Card>
      <View style={{ gap: space.md }} testID="rs-summary">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('portal.rs.summary', { year: String(summary.taxYear) })}
        </Text>
        {summary.current ? null : (
          <Text testID="rs-stale" color={colors.warning} accessibilityRole="alert">
            {copyOf('portal.rs.stale')}
          </Text>
        )}
        <Lines
          id="rs-incomes"
          title={copyOf('portal.rs.incomes')}
          lines={summary.incomes}
          currency={currency}
        />
        <Line
          label={copyOf('portal.rs.withheld')}
          amount={summary.withheld}
          currency={currency}
          testID="rs-withheld"
        />
        <Lines
          id="rs-reliefs"
          title={copyOf('portal.rs.reliefs')}
          lines={summary.reliefs}
          currency={currency}
        />
        <View testID="rs-result">
          <Line
            label={copyOf(RESULT_KEY[result.kind])}
            amount={result.amount}
            currency={currency}
            testID="rs-result-amount"
          />
        </View>
        {summary.verify.length > 0 ? (
          <Text testID="rs-verify" variant="caption" color={colors.textSecondary}>
            {copyOf('portal.rs.verify')}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

function DiscountNote({ value, currency }: Readonly<{ value: unknown; currency: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const discount: PayDiscount | null = discountOf(value);
  if (!discount) return null;
  return (
    <View style={{ gap: 2 }} testID="rs-discount">
      <Text>
        {copyOf('portal.rs.discount', {
          rate: discount.rate,
          date: formatDate(discount.until, lang),
        })}
      </Text>
      {discount.cap ? (
        <Text variant="caption" color={colors.textSecondary} testID="rs-discount-cap">
          {copyOf('portal.rs.discount.cap', { cap: moneyText(discount.cap, currency, lang) })}
        </Text>
      ) : null}
      {discount.condition ? (
        <Text variant="caption" color={colors.textSecondary}>
          {localText(discount.condition, lang)}
        </Text>
      ) : null}
      {discount.verify ? (
        <Text variant="caption" color={colors.warning} testID="rs-discount-verify">
          {copyOf('portal.rs.discount.verify')}
        </Text>
      ) : null}
    </View>
  );
}

/** The plain line while the firm checks her identity first (`holds` has `aml`). */
export function HoldNote({ view }: Readonly<{ view: ReturnView }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!holdsAml(view)) return null;
  return (
    <Text testID="rs-hold" color={colors.textSecondary}>
      {copyOf('portal.rs.hold.aml')}
    </Text>
  );
}

function Detail({
  label,
  value,
  testID,
}: Readonly<{ label: string; value: string; testID: string }>) {
  const colors = useColors();
  return (
    <View style={{ gap: 2 }}>
      <Text variant="caption" color={colors.textSecondary}>
        {label}
      </Text>
      <Text testID={testID}>{value}</Text>
    </View>
  );
}

/** After filing: the NRA receipt number, and what to pay and by when (details to be checked while `verify`), or the refund. */
export function AfterFiling({ view }: Readonly<{ view: ReturnView }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { pay, refund, job } = view;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="rs-filed">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('portal.rs.filed')}
        </Text>
        {job?.nraNumber ? (
          <Detail label={copyOf('portal.rs.nra')} value={job.nraNumber} testID="rs-nra" />
        ) : null}
        {pay ? (
          <View style={{ gap: space.sm }} testID="rs-pay">
            <Detail
              label={copyOf('portal.rs.pay.amount', { date: formatDate(pay.due, lang) })}
              value={moneyText(pay.amount, pay.currency, lang)}
              testID="rs-pay-amount"
            />
            <Detail
              label={copyOf('portal.rs.pay.payee')}
              value={localText(pay.payee, lang)}
              testID="rs-pay-payee"
            />
            <Detail label={copyOf('portal.rs.pay.iban')} value={pay.iban} testID="rs-pay-iban" />
            <Detail
              label={copyOf('portal.rs.pay.code')}
              value={pay.paymentCode}
              testID="rs-pay-code"
            />
            <DiscountNote value={pay.discount} currency={pay.currency} />
            {pay.verify ? (
              <Text testID="rs-pay-verify" color={colors.warning} accessibilityRole="alert">
                {copyOf('portal.rs.pay.verify')}
              </Text>
            ) : null}
          </View>
        ) : null}
        {refund ? (
          <View testID="rs-refund" style={{ gap: space.xs }}>
            <Text>
              {copyOf('portal.rs.refund', {
                amount: moneyText(refund.amount, refund.currency, lang),
              })}
            </Text>
            {refund.text ? (
              <Text color={colors.textSecondary}>{localText(refund.text, lang)}</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </Card>
  );
}
