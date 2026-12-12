import { useLocalSearchParams } from 'expo-router';
import { JoinFirmScreen } from '../features/firmInvite/components/JoinFirmScreen';
import { codeFromParam } from '../features/delegation/model/delegation';

/** The link in a firm invitation mail lands here: `/join-firm?code=` (the link parser maps `/firm/invitations/accept`). */
export default function JoinFirmRoute() {
  const params = useLocalSearchParams<{ code?: string }>();
  return <JoinFirmScreen code={codeFromParam(params.code)} />;
}
