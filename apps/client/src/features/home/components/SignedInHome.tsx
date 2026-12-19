import { type Href, useRouter } from 'expo-router';
import { useAuth, useI18n } from '../../../providers';
import { useHome } from '../hooks/useHome';
import { useReturns } from '../hooks/useReturns';
import { chooseCase, unchooseCase } from '../../questionnaire';
import { hrefForNext } from '../model/home';
import { HomeBody } from './HomeBody';

/** The signed-in home: loads the stages and sends "Continue" to the place the server names. */
export function SignedInHome({ me }: { me: { id: string; roles: string[] } }) {
  const { signOut } = useAuth();
  const { toggle, selectCountry } = useI18n();
  const router = useRouter();
  const load = useHome(true);
  const returns = useReturns(true);
  const home = load.status === 'ready' ? load.home : null;
  return (
    <HomeBody
      me={me}
      home={home}
      {...(load.status === 'error' ? { onRetry: load.retry } : {})}
      returns={{
        cases: returns.cases,
        choices: returns.choices,
        failed: returns.failed,
        onStart: returns.start,
        onOpen: (caseId) => {
          const opened = returns.cases.find((c) => c.id === caseId);
          const j = opened?.jurisdiction;
          if (j) selectCountry(j.country, j.taxYear);
          chooseCase(me.id, caseId);
          router.push('/interview' as Href);
        },
      }}
      onContinue={() => {
        unchooseCase();
        router.push((home ? hrefForNext(home.next) : '/interview') as Href);
      }}
      onDocuments={() => {
        unchooseCase();
        router.push('/documents' as Href);
      }}
      onAccount={() => router.push('/account' as Href)}
      onDelegations={() => router.push('/delegations' as Href)}
      onClients={() => router.push('/accountant/clients' as Href)}
      onApproval={() => router.push('/approval' as Href)}
      onSignOut={() => void signOut()}
      onToggleLang={toggle}
    />
  );
}
