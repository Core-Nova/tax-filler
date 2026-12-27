import { ActivityIndicator, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinkButton, PrimaryButton, Text, Tap } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';
import { usePlatform } from '../../../platform';
import { useI18n } from '../../../providers';
import { fixed, space } from '../../../theme/tokens';
import { type CameraSession, useCameraSession } from '../hooks/useCameraSession';
import { type ScanSubmit, type ScanTarget, useScanUpload } from '../hooks/useScanUpload';
import { MAX_PAGES } from '../model/pages';
import { PagesStrip } from './PagesStrip';
import { QuadOverlay } from './QuadOverlay';

/** The round shutter: a white ring, large, never smaller than the minimum tap target. */
function Shutter({
  onPress,
  disabled,
  label,
}: {
  onPress: () => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <Tap
      testID="scan-shutter"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: 72,
        height: 72,
        borderRadius: 36,
        borderWidth: 4,
        borderColor: fixed.scanShutter,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: fixed.scanShutter }}
      />
    </Tap>
  );
}

/** The line above the shutter: retaking, the page limit, or the live hint. */
function hintText(session: CameraSession, say: (key: MessageKey) => string): string {
  const { pages, retakeId } = session.state;
  const retakeAt = pages.findIndex((p) => p.id === retakeId);
  if (retakeAt >= 0) return fill(say('scan.retaking'), { n: retakeAt + 1 });
  if (pages.length >= MAX_PAGES) return fill(say('scan.max'), { max: MAX_PAGES });
  return say(`scan.hint.${session.hint}`);
}

function ShutterRow({
  session,
  edgeDetection,
  full,
  building,
}: {
  session: CameraSession;
  edgeDetection: boolean;
  full: boolean;
  building: boolean;
}) {
  const { t } = useI18n();
  const { scanner } = usePlatform();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {edgeDetection ? (
        <LinkButton
          testID="scan-auto"
          label={t(session.auto ? 'scan.auto.on' : 'scan.auto.off')}
          color={fixed.scanInk}
          onPress={() => session.setAuto(!session.auto)}
        />
      ) : (
        <View style={{ width: 48 }} />
      )}
      <Shutter
        label={t('scan.shutter')}
        disabled={!session.ready || session.busy || full || building}
        onPress={session.shoot}
      />
      {scanner.systemScanAvailable ? (
        <LinkButton
          testID="scan-system"
          label={t('scan.system')}
          color={fixed.scanInk}
          onPress={() => void session.importSystem()}
        />
      ) : (
        <View style={{ width: 48 }} />
      )}
    </View>
  );
}

function BottomPanel({
  session,
  submit,
  edgeDetection,
  onDone,
}: {
  session: CameraSession;
  submit: ScanSubmit;
  edgeDetection: boolean;
  onDone: () => void;
}) {
  const { t, errorText } = useI18n();
  const { pages, selectedId, retakeId } = session.state;
  const building = submit.status === 'building';
  return (
    <View style={{ backgroundColor: fixed.scanBar, padding: space.lg, gap: space.md }}>
      <Text
        testID="scan-hint"
        accessibilityRole="alert"
        color={fixed.scanInk}
        style={{ textAlign: 'center' }}
      >
        {hintText(session, t)}
      </Text>
      {(submit.error ?? session.error) ? (
        <Text testID="scan-error" accessibilityRole="alert" color={fixed.scanInk}>
          {errorText(submit.error ?? session.error)}
        </Text>
      ) : null}
      <PagesStrip pages={pages} selectedId={selectedId} dispatch={session.dispatch} />
      <ShutterRow
        session={session}
        edgeDetection={edgeDetection}
        full={pages.length >= MAX_PAGES && !retakeId}
        building={building}
      />
      {building ? (
        <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'center' }}>
          <ActivityIndicator color={fixed.scanInk} />
          <Text color={fixed.scanInk}>{t('scan.building')}</Text>
        </View>
      ) : null}
      <PrimaryButton
        testID="scan-done"
        label={t('scan.done')}
        disabled={pages.length === 0}
        loading={building}
        onPress={onDone}
      />
    </View>
  );
}

/** The live camera with its controls, the pages strip and the upload button. */
export function CameraStage({
  caseId,
  edgeDetection,
  onFinished,
  onClose,
  target,
}: {
  caseId: string | undefined;
  target: ScanTarget | undefined;
  edgeDetection: boolean;
  onFinished: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { scanner } = usePlatform();
  const session = useCameraSession(edgeDetection);
  const { submit, send } = useScanUpload(caseId, onFinished, target);
  const Preview = scanner.View;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: fixed.scanBackdrop }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingHorizontal: space.lg,
        }}
      >
        <LinkButton
          testID="scan-close"
          label={t('scan.close')}
          color={fixed.scanInk}
          onPress={onClose}
        />
        <Text color={fixed.scanInk} testID="scan-count">
          {fill(t('scan.pages.count'), { count: session.state.pages.length })}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Preview
          testID="scan-camera"
          accessibilityLabel={t('scan.camera.label')}
          onReady={session.onReady}
          onError={session.onError}
        />
        <QuadOverlay quad={session.outline} label={t('scan.outline.label')} />
        {session.failed ? (
          <Text
            testID="scan-camera-error"
            accessibilityRole="alert"
            color={fixed.scanInk}
            style={{ padding: space.xl }}
          >
            {t('scan.camera.error')}
          </Text>
        ) : null}
      </View>
      <BottomPanel
        session={session}
        submit={submit}
        edgeDetection={edgeDetection}
        onDone={() => void send(session.state.pages)}
      />
    </SafeAreaView>
  );
}
