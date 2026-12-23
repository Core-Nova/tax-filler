import { View } from 'react-native';
import type { Api } from '../../../api/client';
import { Card, LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { type BrokerNotice, useBrokerCsv } from '../hooks/useBrokerCsv';
import type { CsvIssue } from '../model/brokerCsv';

/** At most this many problems are listed; the service sends at most 50. */
const SHOWN_ISSUES = 20;

function NoticeLine({ notice }: Readonly<{ notice: BrokerNotice | null }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!notice) return null;
  return (
    <Text
      testID="broker-csv-notice"
      aria-live="polite"
      {...(notice.error ? { color: colors.error, accessibilityRole: 'alert' as const } : {})}
    >
      {copyOf(notice.key, notice.values)}
    </Text>
  );
}

/** The problems of a refused file: line, column and code (never a cell's text). */
function IssueList({ issues }: Readonly<{ issues: CsvIssue[] }>) {
  const copyOf = useCopy();
  if (issues.length === 0) return null;
  return (
    <View style={{ gap: space.xs }} testID="broker-csv-issues">
      {issues.slice(0, SHOWN_ISSUES).map((i, n) => (
        <Text
          key={`${String(i.row)}:${i.column}:${i.code}`}
          variant="caption"
          testID={`broker-csv-issue-${String(n)}`}
        >
          {i.row === 0
            ? copyOf('documents.brokerCsv.issue.file', { code: i.code })
            : copyOf('documents.brokerCsv.issue', {
                row: String(i.row),
                column: i.column || '-',
                code: i.code,
              })}
        </Text>
      ))}
    </View>
  );
}

/**
 * K19 (flag `documents.broker_csv`): trades from a broker statement as one CSV file in our own neutral layout, with a
 * header-only template to download. Each row becomes a "broker statement" document; "Confirm all" stores them in one
 * go, and anything not ready stays in the list below to check one by one. Phone and web alike.
 */
export function BrokerCsvCard(
  props: Readonly<{
    api: Api;
    caseId: { current: string | undefined };
    refresh: (silent?: boolean) => Promise<void>;
  }>,
) {
  const on = useFlag('documents.broker_csv');
  const copyOf = useCopy();
  const { api, caseId, refresh } = props;
  const csv = useBrokerCsv({
    api,
    caseId: () => caseId.current,
    onChanged: () => void refresh(true),
  });
  if (!on) return null;
  return (
    <Card testID="broker-csv">
      <Text variant="label" accessibilityRole="header" aria-level={2}>
        {copyOf('documents.brokerCsv.title')}
      </Text>
      <Text>{copyOf('documents.brokerCsv.intro')}</Text>
      <Text variant="caption">{copyOf('documents.brokerCsv.columns')}</Text>
      <Text variant="caption">{copyOf('documents.brokerCsv.amounts')}</Text>
      <LinkButton
        testID="broker-csv-template"
        label={copyOf('documents.brokerCsv.template')}
        onPress={() => void csv.template(copyOf('documents.brokerCsv.title'))}
      />
      <SecondaryButton
        testID="broker-csv-pick"
        label={copyOf(csv.busy ? 'documents.brokerCsv.working' : 'documents.brokerCsv.pick')}
        disabled={csv.busy}
        onPress={() => void csv.pick()}
      />
      <NoticeLine notice={csv.notice} />
      <IssueList issues={csv.issues} />
      {csv.pending.length > 0 ? (
        <SecondaryButton
          testID="broker-csv-confirm"
          label={copyOf('documents.brokerCsv.confirmAll', { count: String(csv.pending.length) })}
          disabled={csv.busy}
          onPress={() => void csv.confirmAll()}
        />
      ) : null}
    </Card>
  );
}
