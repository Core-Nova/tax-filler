import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../../api/client';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import {
  type FeeChangeProblem,
  FeeLetterView,
  PERCENT,
  feeChangeProblem,
  percentOf,
} from '../../feeLetter';
import { useFirm } from '../hooks/FirmProvider';
import { useFeeLetter } from '../hooks/useFeeLetter';
import { ChipButton } from './FirmParts';

interface Line {
  serviceKey: string;
  from?: string;
}

const MESSAGES: Record<Exclude<FeeChangeProblem['kind'], 'notice'>, string> = {
  percent: 'feeLetter.percentInvalid',
  conflict: 'feeLetter.conflict',
  notDraft: 'feeLetter.notDraft',
  forbidden: 'feeLetter.forbidden',
  failed: 'feeLetter.failed',
};

/** The proposal's lines with their start date; a refused date shows the message right under it. */
function LineDates({
  proposal,
  tooSoon,
  serviceName,
}: Readonly<{
  proposal: RecordEnvelope;
  tooSoon: number[];
  serviceName: (key: string) => string;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const lines = ((proposal.data as { lines?: Line[] }).lines ?? []).map((line, index) => ({
    line,
    index,
  }));
  return (
    <View style={{ gap: space.xs }}>
      {lines.map(({ line, index }) => (
        <View key={index} style={{ gap: 2 }}>
          <Text variant="caption">
            {copyOf('feeLetter.lineFrom', {
              n: String(index + 1),
              service: serviceName(line.serviceKey),
              date: line.from ? formatDate(line.from, lang) : '-',
            })}
          </Text>
          {tooSoon.includes(index) ? (
            <Text
              testID={`fee-change-date-error-${String(index)}`}
              color={colors.error}
              accessibilityRole="alert"
            >
              {copyOf('feeLetter.noticePeriod')}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Percent and "change the fees" of a draft proposal; the refusals come back as lines under the dates or a message. */
function FeeChangeForm({
  proposal,
  serviceName,
  onChanged,
}: Readonly<{
  proposal: RecordEnvelope;
  serviceName: (key: string) => string;
  onChanged: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const [percent, setPercent] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FeeChangeProblem | null>(null);
  const [done, setDone] = useState(false);
  const valid = PERCENT.test(percentOf(percent));

  const apply = useCallback(async () => {
    setBusy(true);
    setProblem(null);
    setDone(false);
    try {
      await api.changeProposalFees(proposal.id, proposal.version, percentOf(percent));
      setDone(true);
      onChanged();
    } catch (error) {
      setProblem(error instanceof ApiError ? feeChangeProblem(error) : { kind: 'failed' });
    } finally {
      setBusy(false);
    }
  }, [api, proposal.id, proposal.version, percent, onChanged]);

  return (
    <View style={{ gap: space.sm }} testID="fee-change-form">
      <LineDates
        proposal={proposal}
        tooSoon={problem?.kind === 'notice' ? problem.lines : []}
        serviceName={serviceName}
      />
      <Field
        testID="fee-change-percent"
        label={copyOf('feeLetter.percent')}
        hint={copyOf('feeLetter.percentHint')}
        value={percent}
        keyboardType="numbers-and-punctuation"
        onChangeText={setPercent}
      />
      <PrimaryButton
        testID="fee-change-apply"
        label={copyOf('feeLetter.apply')}
        disabled={busy || !valid}
        onPress={() => void apply()}
      />
      {problem && problem.kind !== 'notice' ? (
        <Text testID="fee-change-problem" color={colors.error} accessibilityRole="alert">
          {copyOf(MESSAGES[problem.kind])}
        </Text>
      ) : null}
      {done ? <Text testID="fee-change-done">{copyOf('feeLetter.changed')}</Text> : null}
    </View>
  );
}

/**
 * The "Fee-change letter" section of a proposal on the firm's screen: the letter the fee change drafted (read-only,
 * sent with the proposal) and, while the proposal is a draft, the form that applies a percent. Opened on demand, so a
 * list of proposals reads no letter until one is asked for.
 */
export function FeeLetterSection({
  proposal,
  serviceName,
  onChanged,
}: Readonly<{
  proposal: RecordEnvelope;
  serviceName: (key: string) => string;
  onChanged: () => void;
}>) {
  const copyOf = useCopy();
  const [open, setOpen] = useState(false);
  const { state, reload } = useFeeLetter(proposal.id, open);
  const draft = proposal.status.key === 'draft';
  return (
    <View style={{ gap: space.sm }} testID={`fee-letter-section-${proposal.id}`}>
      <ChipButton
        testID={`fee-letter-toggle-${proposal.id}`}
        label={copyOf(open ? 'feeLetter.hide' : 'feeLetter.show')}
        selected={open}
        onPress={() => {
          setOpen(!open);
        }}
      />
      {open ? (
        <View style={{ gap: space.md }}>
          <Text variant="answer" accessibilityRole="header" aria-level={3}>
            {copyOf('feeLetter.title')}
          </Text>
          {state.status === 'loading' ? <Text>{copyOf('feeLetter.loading')}</Text> : null}
          {state.status === 'none' ? (
            <Text testID="fee-letter-none">{copyOf('feeLetter.none')}</Text>
          ) : null}
          {state.status === 'error' ? (
            <Text testID="fee-letter-error">{copyOf('feeLetter.unavailable')}</Text>
          ) : null}
          {state.status === 'ready' ? (
            <FeeLetterView letter={state.letter} serviceName={serviceName} />
          ) : null}
          {draft ? (
            <FeeChangeForm
              proposal={proposal}
              serviceName={serviceName}
              onChanged={() => {
                reload();
                onChanged();
              }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
