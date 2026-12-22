import type { RecordEnvelope } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { formatDate, formatDateTime } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { StatusChip } from '../../records/components/PanelParts';
import { type SignStepKey, proposalFacts, proposalLines, signPath } from '../model/proposals';
import { Section } from './FileParts';

/** A reached step is blue, a signature green; a step not reached yet is neutral. */
function stepTone(key: SignStepKey, done: boolean): RecordEnvelope['status']['tone'] {
  if (!done) return 'neutral';
  return key === 'signed' ? 'success' : 'info';
}

/** The e-signature path: Drafted, Sent, Viewed, Signed, each ticked once reached; how it ended when it did not sign. */
export function SignPathView({ record }: Readonly<{ record: RecordEnvelope }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const path = signPath(record);
  return (
    <Section id="proposal-esign" title={copyOf('firm.prop.esign')}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {path.steps.map((step) => (
          <View key={step.key} testID={`proposal-step-${step.key}`} style={{ gap: space.xs }}>
            <StatusChip
              status={{
                key: step.key,
                label: (step.done ? '✓ ' : '') + copyOf(`firm.prop.step.${step.key}`),
                tone: stepTone(step.key, step.done),
              }}
            />
            {step.at ? (
              <Text variant="caption" color={colors.textSecondary}>
                {formatDateTime(step.at, lang)}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {path.ended ? (
        <Text testID="proposal-ended" color={colors.warning}>
          {copyOf(`firm.prop.ended.${path.ended}`)}
        </Text>
      ) : null}
      {path.ended === 'declined' && proposalFacts(record).declineReason ? (
        <Text testID="proposal-decline-reason" color={colors.textSecondary}>
          {copyOf('firm.prop.declineReason', { reason: proposalFacts(record).declineReason })}
        </Text>
      ) : null}
    </Section>
  );
}

/** The lines: service, the company it is for, the start and the fee; the server's total under them. */
export function LinesView({
  record,
  serviceName,
  entityName,
}: Readonly<{
  record: RecordEnvelope;
  serviceName: (key: string) => string;
  entityName: (id: string) => string;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const lines = proposalLines(record);
  const total = proposalFacts(record).total;
  return (
    <Section id="proposal-lines" title={copyOf('firm.prop.lines')}>
      {lines.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.prop.noLines')}</Text>
      ) : null}
      {lines.map((line, i) => (
        <View key={i} testID={`proposal-line-${String(i)}`} style={{ gap: 2 }}>
          <Text variant="answer">{serviceName(line.serviceKey)}</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {[
              line.entityId ? entityName(line.entityId) : '',
              line.from ? copyOf('firm.prop.from', { date: formatDate(line.from, lang) }) : '',
              line.fee,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      ))}
      {total ? (
        <Text testID="proposal-total" variant="answer">
          {copyOf('firm.eng.total', { total })}
        </Text>
      ) : null}
    </Section>
  );
}
