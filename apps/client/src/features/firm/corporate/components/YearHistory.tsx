import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, Text } from '../../../../components/ui';
import { formatDateTime } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { formatMoney } from '../../../finish';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useDirectory } from '../../hooks/useDirectory';
import { CorporateNoticeLine } from './CorporateParts';
import { HistoryLines } from '../../accounting/components/HistoryLines';
import { fire } from '../../accounting/hooks/useCalls';
import { useCorporateApi, useCorporateCalls } from '../hooks/useCorporateApi';
import type { CorporateSnapshot, CorporateSnapshotDetail } from '../model/types';
import { WorkingPaper } from './PaperPanel';

function Close({
  close,
  busy,
  onOpen,
}: Readonly<{ close: CorporateSnapshot; busy: boolean; onOpen: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { memberName } = useDirectory();
  const n = String(close.revision);
  return (
    <View accessibilityRole="listitem" style={{ gap: space.xs }} testID={`corp-close-${n}`}>
      <Text variant="label">
        {copyOf('firm.corp.close', {
          n,
          amount: formatMoney(close.totalDue, close.currency, lang),
        })}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.corp.close.by', {
          when: formatDateTime(close.closedAt, lang),
          who: memberName(close.closedBy),
          version: close.packVersion,
        })}
      </Text>
      <ChipButton
        testID={`corp-close-open-${n}`}
        label={copyOf('firm.corp.close.open', { n })}
        disabled={busy}
        onPress={onOpen}
      />
    </View>
  );
}

/** What happened to the year, and every close with the working paper it was closed with. */
export function YearHistory({
  yearId,
  stamp,
  heading,
}: Readonly<{ yearId: string; stamp: number; heading: string }>) {
  const api = useCorporateApi();
  const copyOf = useCopy();
  const calls = useCorporateCalls();
  const { memberName } = useDirectory();
  const { run } = calls;
  const [paper, setPaper] = useState<CorporateSnapshotDetail | null>(null);
  const key = `${yearId}:${String(stamp)}`;
  const { state, reload } = useLoad(() => api.snapshots(yearId), key);
  const open = useCallback(
    async (revision: number) => {
      const done = await run(() => api.snapshot(yearId, revision));
      if (done) setPaper(done.value);
    },
    [run, api, yearId],
  );
  if (paper) {
    const n = String(paper.snapshot.revision);
    return (
      <View style={{ gap: space.md }}>
        <LinkButton
          align="flex-start"
          testID="corp-close-back"
          label={copyOf('firm.corp.close.back')}
          onPress={() => {
            setPaper(null);
          }}
        />
        <WorkingPaper
          result={paper.result}
          heading={`${heading} · ${copyOf('firm.corp.close.name', { n })}`}
        />
      </View>
    );
  }
  return (
    <View style={{ gap: space.md }}>
      <Section id="corp-closes" title={copyOf('firm.corp.closes')}>
        <LoadGate load={state} onRetry={reload}>
          {({ items }) =>
            items.length === 0 ? (
              <Text testID="corp-closes-empty">{copyOf('firm.corp.closes.empty')}</Text>
            ) : (
              <View accessibilityRole="list" style={{ gap: space.md }}>
                {[...items]
                  .sort((a, b) => b.revision - a.revision)
                  .map((close) => (
                    <Close
                      key={close.revision}
                      close={close}
                      busy={calls.busy}
                      onOpen={() => {
                        fire(open(close.revision));
                      }}
                    />
                  ))}
              </View>
            )
          }
        </LoadGate>
        <CorporateNoticeLine notice={calls.notice} testID="corp-closes-notice" />
      </Section>
      <HistoryLines
        scope="corp"
        load={() => api.history(yearId)}
        loadKey={key}
        memberName={memberName}
      />
    </View>
  );
}
