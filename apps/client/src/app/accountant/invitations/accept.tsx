import { useLocalSearchParams } from 'expo-router';
import { AcceptInvitationScreen } from '../../../features/delegation/components/AcceptInvitationScreen';
import { codeFromParam } from '../../../features/delegation/model/delegation';

/** The link in the invitation mail lands here: `/accountant/invitations/accept?code=`. */
export default function AcceptInvitationRoute() {
  const params = useLocalSearchParams<{ code?: string }>();
  return <AcceptInvitationScreen code={codeFromParam(params.code)} />;
}
