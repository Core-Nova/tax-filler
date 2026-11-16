import { useCallback } from 'react';
import { type RuleDraft, clampPercentage } from '../model/draft';
import { type FlagDefinition, RULE_ROLES } from '../model/flag';

interface RuleEditorProps {
  flag: FlagDefinition;
  draft: RuleDraft;
  onChange: (draft: RuleDraft) => void;
}

function PercentageField({ draft, onChange }: Omit<RuleEditorProps, 'flag'>) {
  const set = useCallback(
    (value: number) => onChange({ ...draft, percentage: clampPercentage(value) }),
    [draft, onChange],
  );
  return (
    <div className="field">
      <label className="row">
        <input
          type="checkbox"
          checked={draft.usePercentage}
          onChange={(e) => onChange({ ...draft, usePercentage: e.target.checked })}
        />
        <span>Roll out to a percentage of users</span>
      </label>
      <div className="row">
        <input
          type="range"
          min={0}
          max={100}
          aria-label="Percentage slider"
          disabled={!draft.usePercentage}
          value={draft.percentage}
          onChange={(e) => set(Number(e.target.value))}
        />
        <input
          type="number"
          min={0}
          max={100}
          aria-label="Percentage"
          disabled={!draft.usePercentage}
          value={draft.percentage}
          onChange={(e) => set(Number(e.target.value))}
          style={{ width: 80 }}
        />
        <span>%</span>
      </div>
    </div>
  );
}

function RolesField({ draft, onChange }: Omit<RuleEditorProps, 'flag'>) {
  const toggle = useCallback(
    (role: string, on: boolean) =>
      onChange({
        ...draft,
        roles: on ? [...draft.roles, role] : draft.roles.filter((r) => r !== role),
      }),
    [draft, onChange],
  );
  return (
    <fieldset className="field" style={{ border: 0, padding: 0 }}>
      <legend style={{ fontWeight: 600, marginBottom: 4 }}>Roles</legend>
      <div className="row">
        {RULE_ROLES.map((role) => (
          <label key={role} className="row">
            <input
              type="checkbox"
              checked={draft.roles.includes(role)}
              onChange={(e) => toggle(role, e.target.checked)}
            />
            <span>{role}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The editable parts of a flag rule: everyone, percentage, allow list, roles and, for variants, the variant. */
export function RuleEditor({ flag, draft, onChange }: RuleEditorProps) {
  return (
    <div>
      <label className="row field">
        <input
          type="checkbox"
          checked={draft.everyone}
          onChange={(e) => onChange({ ...draft, everyone: e.target.checked })}
        />
        <span>
          <strong>Switch on for everyone</strong>
        </span>
      </label>
      <PercentageField draft={draft} onChange={onChange} />
      <label className="field">
        <span>Allow list (subject ids, one per line)</span>
        <textarea
          rows={4}
          style={{ width: '100%' }}
          value={draft.allowText}
          onChange={(e) => onChange({ ...draft, allowText: e.target.value })}
        />
      </label>
      <RolesField draft={draft} onChange={onChange} />
      {flag.type === 'variant' ? (
        <label className="field">
          <span>Variant for matching users</span>
          <select
            value={draft.variant}
            onChange={(e) => onChange({ ...draft, variant: e.target.value })}
          >
            <option value="">(none)</option>
            {flag.variants.map((variant) => (
              <option key={variant} value={variant}>
                {variant}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
