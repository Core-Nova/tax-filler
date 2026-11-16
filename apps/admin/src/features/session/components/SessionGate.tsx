import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { goTo } from '../api/navigation';
import { LOGIN_URL } from '../api/sessionApi';
import { useSessionState } from '../hooks/useSession';
import { isAdminUser } from '../model/access';

const SIGN_IN_ERRORS: Record<string, string> = {
  not_admin: 'This account has no admin role. Ask an administrator to grant one.',
  failed: 'Sign-in could not be completed. Please try again.',
  invalid_state: 'The sign-in link expired. Please try again.',
};

/** What went wrong at sign-in, from the `signin_error` the BFF adds to the redirect. */
export function signInErrorMessage(search: string): string | undefined {
  const code = new URLSearchParams(search).get('signin_error');
  return code ? (SIGN_IN_ERRORS[code] ?? SIGN_IN_ERRORS['failed']) : undefined;
}

function redirectToLogin(): void {
  goTo(LOGIN_URL);
}

function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="shell-main" style={{ maxWidth: 520, margin: '12vh auto' }}>
      <h1>{title}</h1>
      {children}
    </main>
  );
}

function SignedOut({ reason }: { reason: 'none' | 'logout' }) {
  const error = reason === 'none' ? signInErrorMessage(window.location.search) : undefined;
  // A fresh visit goes straight to sign-in; after an error or a sign-out the person decides.
  const automatic = reason === 'none' && !error;
  useEffect(() => {
    if (automatic) redirectToLogin();
  }, [automatic]);
  if (automatic) return <Notice title="Signing in">Taking you to the sign-in page.</Notice>;
  return (
    <Notice title={reason === 'logout' ? 'You are signed out' : 'Sign-in problem'}>
      {error ? <p className="error">{error}</p> : null}
      <button type="button" className="btn primary" onClick={redirectToLogin}>
        Sign in
      </button>
    </Notice>
  );
}

/** Shows the children only to a signed-in person with an admin role; everyone else gets sign-in. */
export function SessionGate({ children }: { children: ReactNode }) {
  const { state } = useSessionState();
  if (state.status === 'loading') return <Notice title="Loading" />;
  if (state.status === 'failed') {
    return (
      <Notice title="The admin service is not reachable">
        <p className="muted">Try again in a moment.</p>
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          Reload
        </button>
      </Notice>
    );
  }
  if (state.status === 'signedOut') return <SignedOut reason={state.reason} />;
  if (!isAdminUser(state.me.roles)) {
    return <Notice title="No access">This account has no admin role.</Notice>;
  }
  return <>{children}</>;
}
