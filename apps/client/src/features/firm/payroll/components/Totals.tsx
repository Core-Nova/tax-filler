import { View } from 'react-native';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import type { AccountSum, RunTotals } from '../model/types';
import { useMoney } from './PayrollParts';

/** A label with its amount at the end of the line; the most important ones are larger. */
export function AmountLine({
  label,
  amount,
  strong,
  testID,
}: Readonly<{ label: string; amount: string; strong?: boolean; testID?: string }>) {
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        columnGap: space.md,
      }}
    >
      <Text variant="label">{`${label} `}</Text>
      <Text variant={strong ? 'answer' : 'label'}>{amount}</Text>
    </View>
  );
}

const LINES = [
  'gross',
  'employeeContributions',
  'tax',
  'deductions',
  'nonTaxable',
  'net',
  'employerContributions',
  'employerCost',
] as const;
const STRONG: readonly string[] = ['gross', 'net', 'employerCost'];

/** The totals of a sheet, from the gross to what the employer pays in all. */
export function TotalsList({
  totals,
  currency,
}: Readonly<{ totals: RunTotals; currency: string }>) {
  const copyOf = useCopy();
  const money = useMoney(currency);
  return (
    <View style={{ gap: space.xs, maxWidth: 480 }} testID="payroll-totals">
      <Text variant="label">
        {copyOf('firm.payroll.totals.people', { n: String(totals.people) })}
      </Text>
      {LINES.map((name) => (
        <AmountLine
          key={name}
          testID={`payroll-total-${name}`}
          label={copyOf(`firm.payroll.totals.${name}`)}
          amount={money(totals[name])}
          strong={STRONG.includes(name)}
        />
      ))}
    </View>
  );
}

/** What goes to each account: social insurance, pension funds, health insurance and tax. */
export function AccountList({
  accounts,
  currency,
}: Readonly<{ accounts: AccountSum[]; currency: string }>) {
  const copyOf = useCopy();
  const money = useMoney(currency);
  return (
    <View style={{ gap: space.xs, maxWidth: 480 }} testID="payroll-accounts">
      {accounts.map(({ account, amount }) => (
        <AmountLine
          key={account}
          testID={`payroll-account-${account}`}
          label={copyOf(`firm.payroll.account.${account}`)}
          amount={money(amount)}
        />
      ))}
    </View>
  );
}
