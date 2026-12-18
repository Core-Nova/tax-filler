import { useLocalSearchParams, useRouter } from 'expo-router';
import { WorkflowsScreen } from '../../features/firm/components/WorkflowsScreen';

/** Firm → Workflows (AF52); `?tab=` and `?kind=` keep the place, so a tab or a workflow can be linked. */
export default function FirmWorkflows() {
  const params = useLocalSearchParams<{ tab?: string; kind?: string }>();
  const router = useRouter();
  return (
    <WorkflowsScreen
      place={{ tab: params.tab, kind: params.kind }}
      onPlace={(place) => router.setParams({ tab: place.tab, kind: place.kind })}
    />
  );
}
