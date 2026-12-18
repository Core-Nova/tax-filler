import { useMe, useSessionState } from '../hooks/useSession';

/** Who is signed in, the role chips and the sign-out button. */
export function UserMenu() {
  const me = useMe();
  const { logout } = useSessionState();
  return (
    <div className="row" role="group" aria-label="Signed-in user">
      <span className="muted" title={me.user.id}>
        {me.user.id}
      </span>
      {me.roles.map((role) => (
        <span key={role} className="chip" data-testid="role-chip">
          {role}
        </span>
      ))}
      <button type="button" className="btn" onClick={() => void logout()}>
        Sign out
      </button>
    </div>
  );
}
