import { PortalShell } from '../../features/portal/components/PortalShell';
import { useWorkspaceEpoch } from '../../features/workspace/model/workspaces';

export default function PortalLayout() {
  // a new key after a workspace switch: nothing loaded for the previous client portal stays
  return <PortalShell key={useWorkspaceEpoch()} />;
}
