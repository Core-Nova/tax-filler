import { FirmShell } from '../../features/firm/components/FirmShell';
import { useWorkspaceEpoch } from '../../features/workspace/model/workspaces';

export default function FirmLayout() {
  // a new key after a workspace switch: nothing loaded for the previous firm stays
  return <FirmShell key={useWorkspaceEpoch()} />;
}
