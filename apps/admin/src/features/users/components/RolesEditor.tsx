import { useCallback } from 'react';
import { EDITABLE_ROLES, FIXED_ROLE, type AdminUser, rolesText, sameRoles } from '../model/user';

interface RolesEditorProps {
  user: AdminUser;
  selected: string[];
  onChange: (roles: string[]) => void;
  onSave: () => void;
}

/** Role checkboxes for administrators; TAX_USER is shown fixed. */
export function RolesEditor({ user, selected, onChange, onSave }: RolesEditorProps) {
  const toggle = useCallback(
    (role: string) =>
      onChange(selected.includes(role) ? selected.filter((r) => r !== role) : [...selected, role]),
    [onChange, selected],
  );
  return (
    <fieldset className="card">
      <legend>Roles</legend>
      <div className="row">
        <label>
          <input type="checkbox" checked disabled readOnly /> {FIXED_ROLE}
        </label>
        {EDITABLE_ROLES.map((role) => (
          <label key={role}>
            <input
              type="checkbox"
              checked={selected.includes(role)}
              onChange={() => toggle(role)}
            />{' '}
            {role}
          </label>
        ))}
      </div>
      <p className="muted">
        {FIXED_ROLE} stays on every account. Now: {rolesText(user.roles)}.
      </p>
      <button
        type="button"
        className="btn primary"
        disabled={sameRoles(user.roles, selected)}
        onClick={onSave}
      >
        Save roles
      </button>
    </fieldset>
  );
}
