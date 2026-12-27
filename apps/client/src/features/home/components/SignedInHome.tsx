import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useAuth, useI18n } from '../../../providers';
import { useHome } from '../hooks/useHome';
import { useHomeFocus } from '../hooks/useHomeFocus';
import { useReturns } from '../hooks/useReturns';
import { useAdvanceTaxOnHome } from '../../advanceTax';
import { useObligationsOn } from '../../obligations';
import { chooseCase } from '../../questionnaire';
import { mainAction } from '../model/home';
import { HomeBody } from './HomeBody';

/**
 * The signed-in home: loads the stages and the returns. The main button continues the return Home is about (the one
 * just started or opened here, else the server's) and goes where the server says for it.
 */
export function SignedInHome({ me }: { me: { id: string; roles: string[] } }) {
  const { signOut } = useAuth();
  const { toggle } = useI18n();
  const router = useRouter();
  const obligations = useObligationsOn();
  const advanceTax = useAdvanceTaxOnHome();
  const load = useHome(true);
  const returns = useReturns(true);
  const home = load.status === 'ready' ? load.home : null;
  const { focus, pick, handOver } = useHomeFocus(me.id, returns.cases, home);
  return (
    <HomeBody
      me={me}
      home={home}
      focus={focus}
      {...(load.status === 'error' ? { onRetry: load.retry } : {})}
      returns={{
        cases: returns.cases,
        choices: returns.choices,
        failed: returns.failed,
        onStart: (j) => {
          returns.start(j, pick);
        },
        onOpen: (caseId) => {
          const opened = returns.cases.find((c) => c.id === caseId);
          if (opened) pick(opened);
          else chooseCase(me.id, caseId);
          router.push('/interview');
        },
      }}
      onContinue={() => {
        handOver();
        router.push(toHref(mainAction(focus, home).href));
      }}
      onDocuments={() => {
        handOver();
        router.push('/documents');
      }}
      onAccount={() => {
        router.push('/account');
      }}
      onDelegations={() => {
        router.push('/delegations');
      }}
      onClients={() => {
        router.push('/accountant/clients');
      }}
      {...(obligations
        ? {
            onObligations: () => {
              router.push('/obligations');
            },
          }
        : {})}
      {...(advanceTax
        ? {
            onAdvanceTax: () => {
              router.push('/advance-tax');
            },
          }
        : {})}
      onApproval={() => {
        router.push('/approval');
      }}
      onSignOut={() => void signOut()}
      onToggleLang={toggle}
    />
  );
}
