import { View } from 'react-native';
import { Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import { DueText } from '../../accounting/components/Parts';
import { isLate } from '../../accounting/model/months';
import { Section } from '../../components/FileParts';
import { declarationsDue, paymentsOf } from '../model/payments';
import type { RunWork } from '../model/sections';
import { useMoney } from './PayrollParts';
import { DueList } from './PayrollFirmScreen';
import { AmountLine } from './Totals';

/** What has to be paid for the month, to which account and until when, and when the declarations are due. */
export function PaymentsPanel({ work }: Readonly<{ work: RunWork }>) {
  const copyOf = useCopy();
  const { computed, filed } = work.view.run.data;
  const money = useMoney(computed?.currency ?? '');
  const payments = paymentsOf(computed?.totals.accounts ?? [], work.due);
  const today = sofiaDay(new Date());
  return (
    <View style={{ gap: space.md }}>
      <Section
        id="payroll-payments"
        title={copyOf('firm.payroll.section.payments')}
        note={copyOf('firm.payroll.payments.note')}
      >
        {computed ? null : (
          <Text testID="payroll-payments-none">{copyOf('firm.payroll.notComputed')}</Text>
        )}
        {payments.map((p) => (
          <View
            key={p.account}
            style={{ gap: space.xs, maxWidth: 560 }}
            testID={`payroll-payment-${p.account}`}
          >
            <AmountLine
              label={copyOf(`firm.payroll.account.${p.account}`)}
              amount={money(p.amount)}
            />
            <DueText
              due={p.due}
              late={isLate(p.due, null, today)}
              testID={`payroll-payment-due-${p.account}`}
            />
          </View>
        ))}
      </Section>
      <Section id="payroll-declarations-due" title={copyOf('firm.payroll.payments.declarations')}>
        {work.due.length === 0 ? (
          <Text>{copyOf('firm.vat.due.unknown')}</Text>
        ) : (
          <DueList due={declarationsDue(work.due)} filed={filed !== null} />
        )}
      </Section>
    </View>
  );
}
