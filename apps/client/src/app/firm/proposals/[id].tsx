import { useLocalSearchParams } from 'expo-router';
import { ProposalDetailScreen } from '../../../features/firm/components/ProposalDetailScreen';

/** `/firm/proposals/<id>`: one proposal with its lines, e-signature path and history. */
export default function FirmProposal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProposalDetailScreen id={id} />;
}
