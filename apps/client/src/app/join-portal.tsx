import { useLocalSearchParams } from 'expo-router';
import { JoinPortalScreen } from '../features/portalInvite/components/JoinPortalScreen';
import { codeFromParam } from '../features/delegation/model/delegation';

/** The link in a portal invitation mail lands here: `/join-portal?code=` (the link parser maps `/portal/invitations/accept`). */
export default function JoinPortalRoute() {
  const params = useLocalSearchParams<{ code?: string }>();
  return <JoinPortalScreen code={codeFromParam(params.code)} />;
}
