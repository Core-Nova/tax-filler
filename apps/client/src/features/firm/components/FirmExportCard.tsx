import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Announcement } from '../../../components/announcer';
import { LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { UploadProgressBar } from '../../documents/components/UploadProgressBar';
import { useFirmExports } from '../hooks/useFirmExports';
import { useFirm } from '../hooks/FirmProvider';
import { type FirmExport, exportRunning, progressOf, statusLine } from '../model/firmExport';
import { can } from '../model/more';
import { Section } from './FileParts';

type Copy = ReturnType<typeof useCopy>;

/** What the export holds and how long it is kept, said before it starts. */
function Confirm({
  busy,
  onYes,
  onNo,
  copyOf,
}: Readonly<{
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
  copyOf: Copy;
}>) {
  return (
    <View
      testID="fexp-confirm"
      role="alertdialog"
      aria-label={copyOf('firm.fexp.confirm.title')}
      style={{ gap: space.sm }}
    >
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.fexp.confirm.title')}
      </Text>
      <Text>{copyOf('firm.fexp.confirm.contents')}</Text>
      <Text>{copyOf('firm.fexp.confirm.kept')}</Text>
      <PrimaryButton
        testID="fexp-confirm-yes"
        label={copyOf('firm.fexp.confirm.yes')}
        loading={busy}
        onPress={onYes}
      />
      <LinkButton
        testID="fexp-confirm-no"
        align="flex-start"
        label={copyOf('firm.fexp.confirm.no')}
        onPress={onNo}
      />
    </View>
  );
}

/** The state of the export that is shown: the line, the progress while it is made, and who was left out. */
function Status({ exported, copyOf }: Readonly<{ exported: FirmExport; copyOf: Copy }>) {
  const colors = useColors();
  const line = statusLine(exported);
  const { done, total, percent } = progressOf(exported);
  const progress = copyOf('firm.fexp.progress', { done: String(done), total: String(total) });
  return (
    <View style={{ gap: space.xs }}>
      <Text
        testID="fexp-status"
        accessibilityRole={exported.status === 'failed' ? 'alert' : undefined}
      >
        {copyOf(line.key, line.values)}
      </Text>
      {exportRunning(exported) ? (
        <>
          <Text testID="fexp-progress-text">{progress}</Text>
          <UploadProgressBar testID="fexp-progress" label={progress} percent={percent} />
          <Announcement message={progress} />
        </>
      ) : null}
      {exported.clientsLeftOut > 0 ? (
        <Text testID="fexp-left-out" variant="caption" color={colors.textSecondary}>
          {copyOf('firm.fexp.leftOut', { n: String(exported.clientsLeftOut) })}
        </Text>
      ) : null}
    </View>
  );
}

/** The card for one state of the hook: pure, so a test can hand it any export. */
export function FirmExportView({
  exported,
  starting,
  linking,
  problem,
  onStart,
  onDownload,
}: Readonly<{
  exported: FirmExport | null;
  starting: boolean;
  linking: boolean;
  problem: string | null;
  onStart: () => void;
  onDownload: (exportId: string) => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const [asking, setAsking] = useState(false);
  const running = exportRunning(exported);
  return (
    <Section id="fexp" title={copyOf('firm.fexp.title')} note={copyOf('firm.fexp.note')}>
      {exported ? (
        <Status exported={exported} copyOf={copyOf} />
      ) : (
        <Text testID="fexp-status">{copyOf('firm.fexp.none')}</Text>
      )}
      {linking ? <ActivityIndicator color={colors.brand} /> : null}
      {exported?.status === 'ready' ? (
        <PrimaryButton
          testID="fexp-download"
          label={copyOf('firm.fexp.download')}
          loading={linking}
          onPress={() => {
            onDownload(exported.id);
          }}
        />
      ) : null}
      {asking && !running ? (
        <Confirm
          busy={starting}
          copyOf={copyOf}
          onNo={() => {
            setAsking(false);
          }}
          onYes={() => {
            setAsking(false);
            onStart();
          }}
        />
      ) : null}
      {!asking && !running ? (
        <SecondaryButton
          testID="fexp-start"
          label={copyOf(exported ? 'firm.fexp.startAgain' : 'firm.fexp.start')}
          disabled={starting}
          onPress={() => {
            setAsking(true);
          }}
        />
      ) : null}
      {problem ? (
        <Text testID="fexp-problem" color={colors.error} accessibilityRole="alert">
          {copyOf(problem)}
        </Text>
      ) : null}
    </Section>
  );
}

/**
 * Settings, portal and security: the export of every client's files (AF27, partners, `client.offboard`). Nothing is
 * shown while the flag is off (404), for a member without the permission or one the service refuses (403), or while
 * the first read is going.
 */
export function FirmExportCard() {
  const { me } = useFirm();
  if (!can(me, 'client.offboard')) return null;
  return <FirmExportLoaded />;
}

function FirmExportLoaded() {
  const copyOf = useCopy();
  const { state, exported, starting, linking, problem, begin, download } = useFirmExports();
  if (state === 'loading' || state === 'hidden') return null;
  if (state === 'failed') {
    return (
      <Section id="fexp" title={copyOf('firm.fexp.title')}>
        <Text testID="fexp-load-failed" accessibilityRole="alert">
          {copyOf('firm.fexp.loadFailed')}
        </Text>
      </Section>
    );
  }
  return (
    <FirmExportView
      exported={exported}
      starting={starting}
      linking={linking}
      problem={problem}
      onStart={begin}
      onDownload={download}
    />
  );
}
