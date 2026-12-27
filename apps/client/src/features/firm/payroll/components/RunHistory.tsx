import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { formatDateTime } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { HistoryLines } from '../../accounting/components/HistoryLines';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useDirectory } from '../../hooks/useDirectory';
import { usePayrollApi } from '../hooks/usePayroll';
import type { RunWork } from '../model/sections';
import type { PayrollSnapshot } from '../model/types';
import { useMoney } from './PayrollParts';

/** One close: when, by whom, its sums, and its sheet and declarations as they were then. */
function Close({
  snapshot,
  filed,
  work,
}: Readonly<{ snapshot: PayrollSnapshot; filed: boolean; work: RunWork }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { memberName } = useDirectory();
  const money = useMoney(snapshot.currency);
  const { revision, totals } = snapshot;
  return (
    <View
      style={{ gap: space.sm }}
      accessibilityRole="listitem"
      testID={`payroll-close-${String(revision)}`}
    >
      <Text variant="label">
        {copyOf(filed ? 'firm.payroll.closes.filed' : 'firm.payroll.closes.n', {
          n: String(revision),
        })}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {`${formatDateTime(snapshot.closedAt, lang)} · ${memberName(snapshot.closedBy)}`}
      </Text>
      <Text variant="caption">
        {copyOf('firm.payroll.months.totals', {
          n: String(totals.people),
          net: money(totals.net),
          cost: money(totals.employerCost),
        })}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {(['payslips', 'declarations'] as const).map((section) => (
          <ChipButton
            key={section}
            testID={`payroll-close-${section}-${String(revision)}`}
            label={copyOf(`firm.payroll.section.${section}`)}
            accessibilityLabel={copyOf('firm.payroll.closes.open', {
              what: copyOf(`firm.payroll.section.${section}`),
              n: String(revision),
            })}
            onPress={() => {
              work.go({ section, revision });
            }}
          />
        ))}
      </View>
    </View>
  );
}

/** Every close of the month, the last one first, and what happened to it. A close is never overwritten. */
export function RunHistory({ work }: Readonly<{ work: RunWork }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { memberName } = useDirectory();
  const { run } = work.view;
  const key = `${run.id}:${String(work.stamp)}`;
  const { state, reload } = useLoad(() => api.snapshots(run.id), key);
  return (
    <View style={{ gap: space.md }}>
      <Section
        id="payroll-closes"
        title={copyOf('firm.payroll.closes')}
        note={copyOf('firm.payroll.closes.note')}
      >
        <LoadGate load={state} onRetry={reload}>
          {({ items }) =>
            items.length === 0 ? (
              <Text testID="payroll-closes-empty">{copyOf('firm.payroll.closes.empty')}</Text>
            ) : (
              <View style={{ gap: space.lg }} accessibilityRole="list">
                {[...items]
                  .sort((a, b) => b.revision - a.revision)
                  .map((snapshot) => (
                    <Close
                      key={snapshot.revision}
                      snapshot={snapshot}
                      filed={snapshot.revision === run.data.filedRevision}
                      work={work}
                    />
                  ))}
              </View>
            )
          }
        </LoadGate>
      </Section>
      <HistoryLines
        scope="payroll"
        load={() => api.historyOf('runs', run.id)}
        loadKey={key}
        memberName={memberName}
      />
    </View>
  );
}
