import { useRouter } from 'expo-router';
import { PipelineScreen } from '../../features/firm/components/PipelineScreen';
import { WebOnlyGate } from '../../features/firm/components/WebOnlyGate';

export default function FirmPipelines() {
  const router = useRouter();
  return (
    <WebOnlyGate screen="pipelines" path="/firm/pipelines" back={() => router.back()}>
      <PipelineScreen />
    </WebOnlyGate>
  );
}
