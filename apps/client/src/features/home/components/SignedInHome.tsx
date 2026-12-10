import { type Href, useRouter } from 'expo-router';
import { useAuth, useI18n } from '../../../providers';
import { useHome } from '../hooks/useHome';
import { hrefForNext } from '../model/home';
import { HomeBody } from './HomeBody';

/** The signed-in home: loads the stages and sends "Continue" to the place the server names. */
export function SignedInHome({ me }: { me: { id: string; roles: string[] } }) {
  const { signOut } = useAuth();
  const { toggle } = useI18n();
  const router = useRouter();
  const load = useHome(true);
  const home = load.status === 'ready' ? load.home : null;
  return (
    <HomeBody
      me={me}
      home={home}
      onContinue={() => router.push((home ? hrefForNext(home.next) : '/interview') as Href)}
      onDocuments={() => router.push('/documents' as Href)}
      onAccount={() => router.push('/account' as Href)}
      onDelegations={() => router.push('/delegations' as Href)}
      onClients={() => router.push('/accountant/clients' as Href)}
      onApproval={() => router.push('/approval' as Href)}
      onSignOut={() => void signOut()}
      onToggleLang={toggle}
    />
  );
}
