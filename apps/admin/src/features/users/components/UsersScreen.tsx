import { type FormEvent, useCallback, useState } from 'react';
import { useMe } from '../../session/hooks/useSession';
import { findUsers } from '../api/usersApi';
import { type AdminUser, problemText } from '../model/user';
import { UserCard } from './UserCard';

type Search =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'failed'; message: string }
  | { status: 'done'; users: AdminUser[] };

function announcement(search: Search): string {
  if (search.status === 'searching') return 'Searching.';
  if (search.status !== 'done') return '';
  if (search.users.length === 0) return 'No account with this email address.';
  return `${search.users.length} account found.`;
}

/** Users: exact-email search and the matching accounts. The address stays in component state, never in the URL. */
export function UsersScreen() {
  const me = useMe();
  const [email, setEmail] = useState('');
  const [searched, setSearched] = useState('');
  const [search, setSearch] = useState<Search>({ status: 'idle' });

  const run = useCallback((address: string, quiet: boolean) => {
    if (!quiet) setSearch({ status: 'searching' });
    findUsers(address).then(
      (users) => setSearch({ status: 'done', users }),
      (error: unknown) => setSearch({ status: 'failed', message: problemText(error) }),
    );
  }, []);

  const submit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      const address = email.trim();
      if (!address) return;
      setSearched(address);
      run(address, false);
    },
    [email, run],
  );

  return (
    <>
      <h1>Users</h1>
      <p className="muted">
        Find an account by its exact email address. There is no listing and no partial search.
      </p>
      <form className="row" role="search" onSubmit={submit} style={{ marginBottom: 16 }}>
        <label className="field" style={{ margin: 0 }}>
          <span>Email address</span>
          <input
            type="email"
            value={email}
            autoComplete="off"
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <button type="submit" className="btn primary" disabled={!email.trim()}>
          Search
        </button>
      </form>
      <div role="status" aria-live="polite">
        {announcement(search)}
      </div>
      {search.status === 'failed' ? (
        <p className="error" role="alert">
          {search.message}
        </p>
      ) : null}
      {search.status === 'done'
        ? search.users.map((user) => (
            <UserCard
              key={user.id}
              user={user}
              staffRoles={me.roles}
              onChanged={() => run(searched, true)}
            />
          ))
        : null}
    </>
  );
}
