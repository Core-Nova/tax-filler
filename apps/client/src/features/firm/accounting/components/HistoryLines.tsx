import { View } from 'react-native';
import type { HistoryLine, HistoryPage } from '@taxfiller/api-types';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { formatDateTime } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import type { Scope } from '../model/scope';

const STATES = ['open', 'checked', 'approved', 'closed', 'filed'];
/** Notes the service writes itself; any other note is what a person typed. */
const NOTES = ['no_second_reviewer'];

function Line({
  scope,
  line,
  memberName,
}: Readonly<{ scope: Scope; line: HistoryLine; memberName: (id: string) => string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const who =
    line.actorId === 'system' ? copyOf('record.history.system') : memberName(line.actorId);
  const moved = line.to && STATES.includes(line.to);
  return (
    <View style={{ gap: 2 }} accessibilityRole="listitem">
      <Text variant="label">
        {moved
          ? copyOf(`firm.${scope}.history.${line.to ?? ''}`)
          : copyOf(`firm.${scope}.history.changed`)}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {`${formatDateTime(line.at, lang)} · ${who}`}
      </Text>
      {line.note ? (
        <Text variant="caption">
          {NOTES.includes(line.note)
            ? copyOf(`firm.${scope}.history.note.${line.note}`)
            : line.note}
        </Text>
      ) : null}
    </View>
  );
}

/** What happened to a month or a record, the newest first: who moved or changed it, and why. */
export function HistoryLines({
  scope,
  load,
  loadKey,
  memberName,
}: Readonly<{
  scope: Scope;
  load: () => Promise<HistoryPage>;
  /** Changes when the lines have to be read again. */
  loadKey: string;
  memberName: (id: string) => string;
}>) {
  const copyOf = useCopy();
  const { state, reload } = useLoad(load, loadKey);
  return (
    <Section id={`${scope}-history`} title={copyOf(`firm.${scope}.section.history`)}>
      <LoadGate load={state} onRetry={reload}>
        {({ items }) => (
          <View
            style={{ gap: space.md }}
            accessibilityRole="list"
            testID={`${scope}-history-lines`}
          >
            {[...items]
              .sort((a, b) => b.at.localeCompare(a.at))
              .map((line, i) => (
                <Line
                  key={`${line.at}-${String(i)}`}
                  scope={scope}
                  line={line}
                  memberName={memberName}
                />
              ))}
          </View>
        )}
      </LoadGate>
    </Section>
  );
}
