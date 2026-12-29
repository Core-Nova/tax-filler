import { useState } from 'react';
import { View } from 'react-native';
import type { Api } from '../../../api/client';
import { Card, LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { type CsvIssue, csvIssueText } from '../../../i18n/csvIssues';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { type BrokerNotice, useBrokerCsv } from '../hooks/useBrokerCsv';
import { BROKER_COLUMNS } from '../model/brokerCsv';
import '../../../i18n/csvCatalog';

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

/** The problems of a refused file: line, column and what is wrong (never a cell's text). */
function IssueList({ issues }: Readonly<{ issues: CsvIssue[] }>) {
  const { lang } = useI18n();
  if (issues.length === 0) return null;
  return (
    <View style={{ gap: space.xs }} testID="broker-csv-issues">
      {issues.slice(0, SHOWN_ISSUES).map((i, n) => (
        <Text
          key={`${String(i.row)}:${i.column}:${i.code}`}
          variant="caption"
          testID={`broker-csv-issue-${String(n)}`}
        >
          {csvIssueText(lang, i)}
        </Text>
      ))}
    </View>
  );
}

/** How the file is filled in: closed at first, then one line per column (its name in the file and what it holds). */
function FileGuide() {
  const copyOf = useCopy();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <LinkButton
        testID="broker-csv-guide"
        label={copyOf(open ? 'documents.brokerCsv.guideHide' : 'documents.brokerCsv.guide')}
        align="flex-start"
        onPress={() => {
          setOpen((o) => !o);
        }}
      />
      {open
        ? (['required', 'optional'] as const).map((group) => (
            <View key={group} style={{ gap: space.xs }}>
              <Text variant="label">{copyOf(`documents.brokerCsv.${group}`)}</Text>
              {BROKER_COLUMNS[group].map((column) => (
                <Text key={column} testID={`broker-csv-column-${column}`}>
                  <Text variant="label">{column}</Text>
                  {': '}
                  {copyOf(`documents.brokerCsv.column.${column}`)}
                </Text>
              ))}
            </View>
          ))
        : null}
      {open ? <Text variant="caption">{copyOf('documents.brokerCsv.amounts')}</Text> : null}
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
      <FileGuide />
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
