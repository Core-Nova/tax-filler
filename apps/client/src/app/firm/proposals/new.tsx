import { useLocalSearchParams } from 'expo-router';
import { ProposalNewScreen } from '../../../features/firm/components/ProposalNewScreen';

/** `/firm/proposals/new`: write a proposal; its page opens once it is saved. `?client=` and `?service=` are filled in. */
export default function FirmProposalNew() {
  const { client, service } = useLocalSearchParams<{ client?: string; service?: string }>();
  return <ProposalNewScreen client={client ?? ''} service={service ?? ''} />;
}
