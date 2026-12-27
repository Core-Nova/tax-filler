import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { formatDateTime } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { usePlatform } from '../../../../platform';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { fire } from '../../accounting/hooks/useCalls';
import { useVatCalls } from '../hooks/useVatCalls';
import type { VatSnapshot } from '../model/types';
import { Remark } from '../../accounting/components/Parts';
import { VatNoticeLine } from './VatParts';

interface SnapshotProps {
  periodId: string;
  snapshot: VatSnapshot;
  /** The files of the last close, which are the ones to submit. */
  latest: boolean;
  memberName: (id: string) => string;
}

/** One close of the month: when, by whom, and its files to save. */
function Snapshot({ periodId, snapshot, latest, memberName }: Readonly<SnapshotProps>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { files } = usePlatform();
  const calls = useVatCalls();
  const { run } = calls;
  const save = useCallback(
    async (name: string) => {
      const done = await run(() => api.snapshotFile(periodId, snapshot.revision, name));
      if (done) await files.saveBlob?.(done.value.fileName, done.value.blob);
    },
    [run, api, periodId, snapshot.revision, files],
  );
  return (
    <View style={{ gap: space.sm }} testID={`vat-snapshot-${String(snapshot.revision)}`}>
      <Text variant="label">
        {copyOf(latest ? 'firm.vat.files.latest' : 'firm.vat.files.older', {
          n: String(snapshot.revision),
        })}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.vat.files.closed', {
          when: formatDateTime(snapshot.closedAt, lang),
          who: memberName(snapshot.closedBy),
        })}
      </Text>
      {snapshot.files.map((file) => (
        <View
          key={file.name}
          style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}
        >
          <ChipButton
            testID={`vat-file-${String(snapshot.revision)}-${file.name}`}
            label={copyOf('firm.vat.files.save', { name: file.name })}
            disabled={calls.busy || !files.saveBlob}
            onPress={() => {
              fire(save(file.name));
            }}
          />
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.vat.files.records', { n: String(file.records) })}
          </Text>
        </View>
      ))}
      <VatNoticeLine notice={calls.notice} testID="vat-files-notice" />
    </View>
  );
}

/** The files of every close of the month, the last one first. A person submits them: the product does not. */
export function FilesPanel({
  periodId,
  stamp,
  memberName,
}: Readonly<{ periodId: string; stamp: number; memberName: (id: string) => string }>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const { files } = usePlatform();
  const [older, setOlder] = useState(false);
  const { state, reload } = useLoad(() => api.snapshots(periodId), `${periodId}:${String(stamp)}`);
  return (
    <Section id="vat-files" title={copyOf('firm.vat.files.title')}>
      <Remark tone="info" testID="vat-files-submit">
        <Text variant="label">{copyOf('firm.vat.files.submit')}</Text>
      </Remark>
      {files.saveBlob ? null : <Text variant="label">{copyOf('firm.vat.files.webOnly')}</Text>}
      <LoadGate load={state} onRetry={reload}>
        {({ items }) => {
          if (items.length === 0) {
            return <Text testID="vat-files-empty">{copyOf('firm.vat.files.empty')}</Text>;
          }
          const sorted = [...items].sort((a, b) => b.revision - a.revision);
          return (
            <View style={{ gap: space.lg }}>
              {(older ? sorted : sorted.slice(0, 1)).map((snapshot, i) => (
                <Snapshot
                  key={snapshot.revision}
                  periodId={periodId}
                  snapshot={snapshot}
                  latest={i === 0}
                  memberName={memberName}
                />
              ))}
              {sorted.length > 1 ? (
                <ChipButton
                  testID="vat-files-older"
                  label={copyOf('firm.vat.files.showOlder', { n: String(sorted.length - 1) })}
                  selected={older}
                  onPress={() => {
                    setOlder((now) => !now);
                  }}
                />
              ) : null}
            </View>
          );
        }}
      </LoadGate>
    </Section>
  );
}
