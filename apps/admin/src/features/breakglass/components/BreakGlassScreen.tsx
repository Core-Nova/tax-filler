import { useCallback, useState } from 'react';
import { myRequests } from '../api/breakGlassApi';
import { useActiveAccess, useList } from '../hooks/useBreakGlass';
import { useMe } from '../../session/hooks/useSession';
import { AccessBanner } from './AccessBanner';
import { ApprovalQueue } from './ApprovalQueue';
import { MyRequests } from './MyRequests';
import { ReadOnlyCase } from './ReadOnlyCase';
import { RequestForm } from './RequestForm';

/** Support's side: the open session (banner and read-only case) or the request form and "my requests". */
function SupportView() {
  const access = useActiveAccess();
  const requests = useList(myRequests);
  const [busy, setBusy] = useState(false);

  const { reload } = requests;
  const run = useCallback(
    (action: () => Promise<void>) => {
      setBusy(true);
      void action().finally(() => {
        setBusy(false);
        reload();
      });
    },
    [reload],
  );
  const { forget } = access;
  const over = useCallback(
    (message: string) => {
      forget(message);
      reload();
    },
    [forget, reload],
  );

  if (access.active === undefined) return <p role="status">Loading.</p>;
  if (access.active) {
    return (
      <>
        <AccessBanner access={access.active} busy={busy} onEnd={() => run(access.end)} />
        <ReadOnlyCase access={access.active} onOver={over} />
      </>
    );
  }
  return (
    <>
      {access.error ? (
        <p className="error" role="alert">
          {access.error}
        </p>
      ) : null}
      <RequestForm onFiled={requests.reload} />
      <MyRequests state={requests.state} busy={busy} onOpen={(id) => run(() => access.open(id))} />
    </>
  );
}

/**
 * Emergency access (break-glass, PV13b). Support asks to read one user's case for a ticket and, once another staff
 * member approved, opens it read only for 30 minutes; admins work the approval queue. The BFF and identity-service
 * check every step again (four eyes, windows, second factor) and record it.
 */
export function BreakGlassScreen() {
  const me = useMe();
  const support = me.roles.includes('SUPPORT');
  const admin = me.roles.includes('ADMIN');
  return (
    <>
      <h1>Emergency access</h1>
      <p className="muted">
        Read-only access to one user&apos;s case for a support ticket, after a second staff member
        approves. Every step is recorded and the user is told when their data is opened.
      </p>
      {admin ? <ApprovalQueue /> : null}
      {support ? <SupportView /> : null}
    </>
  );
}
