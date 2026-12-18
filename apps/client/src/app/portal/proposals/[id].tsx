import { useLocalSearchParams } from 'expo-router';
import { ProposalScreen } from '../../../features/portal/components/ProposalsScreen';

export default function PortalProposal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProposalScreen id={String(id)} />;
}
