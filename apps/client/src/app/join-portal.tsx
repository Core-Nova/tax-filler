import { useLocalSearchParams } from 'expo-router';
import { JoinPortalScreen } from '../features/portalInvite/components/JoinPortalScreen';
import { codeFromParam } from '../features/delegation/model/delegation';
import { firmFromParam } from '../features/portalInvite/model/branding';

/**
 * The link in a portal invitation mail lands here: `/join-portal?code=` (the link parser maps `/portal/invitations/accept`);
 * AF27: with `firm=` the landing shows that firm's branding.
 */
export default function JoinPortalRoute() {
  const params = useLocalSearchParams<{ code?: string; firm?: string }>();
  return <JoinPortalScreen code={codeFromParam(params.code)} firm={firmFromParam(params.firm)} />;
}
