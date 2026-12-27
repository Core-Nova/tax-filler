import { ActivityIndicator, View } from 'react-native';
import { useScannerPermission } from '../hooks/useScannerPermission';
import type { ScanTarget } from '../hooks/useScanUpload';
import { CameraStage } from './CameraStage';
import { PermissionGate } from './PermissionGate';

/**
 * The document camera (L05), phones only: asks for the camera, then shows the live view with the
 * pages strip. `edgeDetection` is the client flag for the live outline and the automatic shutter.
 * When the person leaves for the file chooser or the upload is queued, the owner decides where
 * to go next (`onClose`, `onFinished`).
 */
export function CameraScreen({
  caseId,
  edgeDetection,
  onFinished,
  onClose,
  target,
}: {
  caseId: string | undefined;
  target?: ScanTarget;
  edgeDetection: boolean;
  onFinished: () => void;
  onClose: () => void;
}) {
  const { permission, request } = useScannerPermission();
  if (permission === 'checking') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }} testID="scan-checking">
        <ActivityIndicator />
      </View>
    );
  }
  if (permission !== 'granted') {
    return (
      <PermissionGate
        denied={permission === 'denied' || permission === 'unavailable'}
        onAllow={() => void request()}
        onChooseFile={onClose}
      />
    );
  }
  return (
    <CameraStage
      caseId={caseId}
      target={target}
      edgeDetection={edgeDetection}
      onFinished={onFinished}
      onClose={onClose}
    />
  );
}
