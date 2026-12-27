import type { RecordEnvelope } from '@taxfiller/api-types';
import { ScrollView, View } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCovering } from '../hooks/useCovering';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { useRecords } from '../hooks/useRecordCalls';
import { COVERED_TYPES, type CoveredType } from '../model/covering';
import { titleOf } from '../model/rows';
import { Section } from './FileParts';
import { FirmFrame } from './FirmParts';

/** How many records of each type the page lists. */
const COVERED_LIMIT = 50;

const SECTION_TITLE: Record<CoveredType, string> = {
  tasks: 'firm.covering.tasks',
  jobs: 'firm.covering.jobs',
  'triage-items': 'firm.covering.items',
};

function CoveredRow({ type, item }: Readonly<{ type: CoveredType; item: RecordEnvelope }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const openRecord = useOpenRecord();
  return (
    <View accessibilityRole="listitem" style={{ gap: space.xs }}>
      <Text>{titleOf(item, lang)}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {item.status.label ?? item.status.key}
      </Text>
      <SecondaryButton
        testID={`covering-open-${item.id}`}
        label={copyOf('firm.covering.open')}
        onPress={() => {
          openRecord(type, item.id);
        }}
      />
    </View>
  );
}

/** One type's records routed to the member for the colleague (`coveredFor`), with its own retry. */
function CoveredSection({ type, accountId }: Readonly<{ type: CoveredType; accountId: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const list = useRecords(type, { coveredFor: accountId, limit: COVERED_LIMIT }, accountId);
  const items = list.state.status === 'ready' ? list.state.data.items : [];
  return (
    <Section
      id={`covering-${type}`}
      title={copyOf(SECTION_TITLE[type])}
      note={
        list.state.status === 'ready'
          ? copyOf('firm.covering.count', { n: String(items.length) })
          : undefined
      }
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {list.state.status === 'ready' && items.length === 0 ? (
        <Text color={colors.textSecondary} testID={`covering-${type}-empty`}>
          {copyOf('firm.covering.empty')}
        </Text>
      ) : (
        <View accessibilityRole="list" style={{ gap: space.sm }}>
          {items.map((item) => (
            <CoveredRow key={item.id} type={type} item={item} />
          ))}
        </View>
      )}
    </Section>
  );
}

/**
 * The work routed to the member while covering for an away colleague (AF05, `/firm/covering?for=<account id>`): the
 * tasks, jobs and inbox items the system gave to the cover instead of them (`coveredFor`), each with a way into it.
 * The services decide what the member may see; the name and the end date come from the Team data when it has them.
 */
export function CoveringScreen({ accountId }: Readonly<{ accountId: string | undefined }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const row = useCovering().find((r) => r.accountId === accountId);
  const title = row
    ? copyOf('firm.covering.title', { name: row.name })
    : copyOf('firm.covering.titlePlain');
  return (
    <FirmFrame title={title}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        {row ? (
          <Text testID="covering-period">
            {copyOf('firm.covering.period', {
              name: row.name,
              until: formatDate(row.until, lang),
            })}
          </Text>
        ) : null}
        {accountId ? (
          COVERED_TYPES.map((type) => (
            <CoveredSection key={type} type={type} accountId={accountId} />
          ))
        ) : (
          <Text testID="covering-none">{copyOf('firm.covering.empty')}</Text>
        )}
      </ScrollView>
    </FirmFrame>
  );
}
