import { View } from 'react-native';
import type { HistoryLine } from '@taxfiller/api-types';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { formatDateTime } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { useAccountingApi } from '../hooks/useAccountingApi';

const STATES = ['open', 'checked', 'approved', 'closed', 'filed'];
/** Notes the service writes itself; any other note is what a person typed. */
const NOTES = ['no_second_reviewer'];

function Line({
  line,
  memberName,
}: Readonly<{ line: HistoryLine; memberName: (id: string) => string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const who =
    line.actorId === 'system' ? copyOf('record.history.system') : memberName(line.actorId);
  const moved = line.to && STATES.includes(line.to);
  return (
    <View style={{ gap: 2 }} accessibilityRole="listitem">
      <Text variant="label">
        {moved ? copyOf(`firm.vat.history.${line.to ?? ''}`) : copyOf('firm.vat.history.changed')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {`${formatDateTime(line.at, lang)} · ${who}`}
      </Text>
      {line.note ? (
        <Text variant="caption">
          {NOTES.includes(line.note) ? copyOf(`firm.vat.history.note.${line.note}`) : line.note}
        </Text>
      ) : null}
    </View>
  );
}

/** What happened to the month, the newest first: who sent it to review, approved, closed, filed or reopened it, and why. */
export function HistoryPanel({
  periodId,
  stamp,
  memberName,
}: Readonly<{ periodId: string; stamp: number; memberName: (id: string) => string }>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.history(periodId), `${periodId}:${String(stamp)}`);
  return (
    <Section id="vat-history" title={copyOf('firm.vat.section.history')}>
      <LoadGate load={state} onRetry={reload}>
        {({ items }) => (
          <View style={{ gap: space.md }} accessibilityRole="list" testID="vat-history-lines">
            {[...items]
              .sort((a, b) => b.at.localeCompare(a.at))
              .map((line, i) => (
                <Line key={`${line.at}-${String(i)}`} line={line} memberName={memberName} />
              ))}
          </View>
        )}
      </LoadGate>
    </Section>
  );
}
