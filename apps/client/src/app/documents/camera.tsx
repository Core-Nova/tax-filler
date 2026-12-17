import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { CameraScreen } from '../../features/capture/components/CameraScreen';
import { useFlag } from '../../features/flags/useFlag';
import { chosenCase } from '../../features/questionnaire/model/stepMemory';
import { usePlatform } from '../../platform';
import { useAuth } from '../../providers';

/**
 * The document camera route (L05). Phones only and behind `documents.camera_scanner`: anywhere
 * else it goes straight back to the documents list, where the file chooser is.
 */
export default function DocumentCameraRoute() {
  const router = useRouter();
  const { state } = useAuth();
  const { scanner } = usePlatform();
  const enabled = useFlag('documents.camera_scanner');
  const edgeDetection = useFlag('documents.camera_edge_detection');
  const { caseId } = useLocalSearchParams<{ caseId?: string }>();
  const userId = state.status === 'signedIn' ? state.me.id : undefined;
  const leave = useCallback(() => router.replace('/documents'), [router]);
  if (!enabled || !scanner.available) return <Redirect href="/documents" />;
  return (
    <CameraScreen
      caseId={caseId || chosenCase(userId)}
      edgeDetection={edgeDetection}
      onFinished={leave}
      onClose={leave}
    />
  );
}
