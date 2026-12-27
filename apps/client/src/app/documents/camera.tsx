import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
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
  const { caseId, docType, replaceId } = useLocalSearchParams<{
    caseId?: string;
    docType?: string;
    replaceId?: string;
  }>();
  // the tile the scan was opened from; without one the scan says what the document is
  const target = useMemo(
    () => (docType ? { slot: docType, ...(replaceId ? { replaceId } : {}) } : undefined),
    [docType, replaceId],
  );
  const userId = state.status === 'signedIn' ? state.me.id : undefined;
  const leave = useCallback(() => router.replace('/documents'), [router]);
  if (!enabled || !scanner.available) return <Redirect href="/documents" />;
  return (
    <CameraScreen
      caseId={caseId || chosenCase(userId)}
      {...(target ? { target } : {})}
      edgeDetection={edgeDetection}
      onFinished={leave}
      onClose={leave}
    />
  );
}
