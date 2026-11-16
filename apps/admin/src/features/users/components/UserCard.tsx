import { useState } from 'react';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { useUserActions } from '../hooks/useUserActions';
import { useUserSessions } from '../hooks/useUserSessions';
import { type AdminUser, mayEditRoles, rolesText, statusText } from '../model/user';
import { RolesEditor } from './RolesEditor';
import { SessionList } from './SessionList';

interface UserCardProps {
  user: AdminUser;
  staffRoles: readonly string[];
  /** Called after a successful change so the account is read again. */
  onChanged: () => void;
}

function formatTime(value: string | null): string {
  return value ?? 'never';
}

function statusClass(status: AdminUser['status']): string {
  if (status === 'active') return 'chip good';
  return status === 'locked' ? 'chip bad' : 'chip warn';
}

function dialogFor(user: AdminUser, pending: string, roles: string[], sessions: number) {
  if (pending === 'lock') {
    return {
      title: `Lock ${user.email}?`,
      confirmLabel: 'Lock account',
      from: statusText(user.status),
      to: statusText('locked'),
      label: 'Status',
    };
  }
  if (pending === 'roles') {
    return {
      title: `Change roles of ${user.email}?`,
      confirmLabel: 'Confirm roles',
      from: rolesText(user.roles),
      to: rolesText(roles),
      label: 'Roles',
    };
  }
  return {
    title: `Sign ${user.email} out everywhere?`,
    confirmLabel: 'Sign out everywhere',
    from: `${sessions} session${sessions === 1 ? '' : 's'}`,
    to: '0 sessions',
    label: 'Sessions',
  };
}

/** One account: facts, sessions, the actions the staff role may use, and role editing for administrators. */
export function UserCard({ user, staffRoles, onChanged }: UserCardProps) {
  const [version, setVersion] = useState(0);
  const [roles, setRoles] = useState<string[]>(user.roles);
  const actions = useUserActions(user, () => {
    setVersion((v) => v + 1);
    onChanged();
  });
  const sessions = useUserSessions(user.id, version);
  const count = sessions.status === 'ready' ? sessions.sessions.length : 0;
  const dialog = dialogFor(user, actions.pending ?? 'lock', roles, count);

  return (
    <section className="card" aria-label={`Account ${user.email}`}>
      <h2>{user.email}</h2>
      <dl className="diff">
        <dt>Status</dt>
        <dd>
          <span className={statusClass(user.status)}>{statusText(user.status)}</span>
        </dd>
        <dt>Roles</dt>
        <dd>{rolesText(user.roles)}</dd>
        <dt>Last sign-in</dt>
        <dd>{formatTime(user.lastSignInAt)}</dd>
        <dt>Second factor</dt>
        <dd>{user.mfaEnabled ? 'On' : 'Off'}</dd>
      </dl>
      <SessionList state={sessions} />
      <div className="row" style={{ margin: '12px 0' }}>
        {user.status === 'locked' ? (
          <button type="button" className="btn" onClick={() => actions.run('unlock')}>
            Unlock account
          </button>
        ) : (
          <button type="button" className="btn danger" onClick={() => actions.ask('lock')}>
            Lock account
          </button>
        )}
        {user.status === 'unverified' ? (
          <button type="button" className="btn" onClick={() => actions.run('resend-verification')}>
            Resend verification email
          </button>
        ) : null}
        <button
          type="button"
          className="btn danger"
          onClick={() => actions.ask('sign-out-everywhere')}
        >
          Sign out everywhere
        </button>
      </div>
      {actions.notice ? <p role="status">{actions.notice}</p> : null}
      {actions.error && !actions.pending ? (
        <p className="error" role="alert">
          {actions.error}
        </p>
      ) : null}
      {mayEditRoles(staffRoles) ? (
        <RolesEditor
          user={user}
          selected={roles}
          onChange={setRoles}
          onSave={() => actions.ask('roles')}
        />
      ) : null}
      {actions.pending ? (
        <ConfirmDialog
          title={dialog.title}
          confirmLabel={dialog.confirmLabel}
          danger
          busy={actions.busy}
          error={actions.error}
          onConfirm={() => actions.confirm(roles)}
          onCancel={actions.cancel}
        >
          <dl className="diff">
            <dt>{dialog.label}</dt>
            <dd style={{ margin: 0 }}>
              {dialog.from} → {dialog.to}
            </dd>
          </dl>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
