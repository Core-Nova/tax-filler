import { type SyntheticEvent, useCallback, useState } from 'react';
import { accountIdsByEmail } from '../api/refundsApi';
import { type PlanPurchase, problemText } from '../model/refund';
import { AccountPurchases } from './AccountPurchases';

type Search =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'failed'; message: string }
  | { status: 'done'; ids: string[] };

function announcement(search: Search): string {
  if (search.status === 'searching') return 'Searching.';
  if (search.status !== 'done') return '';
  return search.ids.length === 0 ? 'No account with this email address.' : 'Account found.';
}

interface AccountLookupProps {
  version: number;
  onPay: (purchase: PlanPurchase) => void;
}

/**
 * Find one account's paid plans by its exact email address, as the Users screen finds people: no listing, no partial
 * search, and the address stays in this component's state, never in the URL. Only the account id is shown.
 */
export function AccountLookup({ version, onPay }: Readonly<AccountLookupProps>) {
  const [email, setEmail] = useState('');
  const [search, setSearch] = useState<Search>({ status: 'idle' });

  const submit = useCallback(
    (event: SyntheticEvent) => {
      event.preventDefault();
      const address = email.trim();
      if (!address) return;
      setSearch({ status: 'searching' });
      accountIdsByEmail(address).then(
        (ids) => {
          setSearch({ status: 'done', ids });
        },
        (error: unknown) => {
          setSearch({ status: 'failed', message: problemText(error, 'list') });
        },
      );
    },
    [email],
  );

  return (
    <section className="card" aria-labelledby="lookup-title">
      <h2 id="lookup-title">One account's paid plans</h2>
      <form className="row" role="search" onSubmit={submit} style={{ marginBottom: 16 }}>
        <label className="field" style={{ margin: 0 }}>
          <span>Email address</span>
          <input
            type="email"
            value={email}
            autoComplete="off"
            onChange={(e) => {
              setEmail(e.target.value);
            }}
          />
        </label>
        <button type="submit" className="btn primary" disabled={!email.trim()}>
          Find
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
        ? search.ids.map((id) => (
            <AccountPurchases key={id} accountId={id} version={version} onPay={onPay} />
          ))
        : null}
    </section>
  );
}
