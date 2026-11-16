import { useCallback, useState } from 'react';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { saveFlagRule } from '../api/flagsApi';
import { messageFor } from '../hooks/useFlags';
import { type RuleDraft, toDraft, toRule } from '../model/draft';
import { type AdminFlag, diffRules } from '../model/flag';
import { FlagHistory } from './FlagHistory';
import { RuleEditor } from './RuleEditor';

interface FlagDrawerProps {
  item: AdminFlag;
  onClose: () => void;
  /** Called after a successful save so the list reloads. */
  onSaved: () => void;
}

/** Detail drawer: edit one flag's rule, confirm old -> new, save, see the history. */
export function FlagDrawer({ item, onClose, onSaved }: FlagDrawerProps) {
  const { flag } = item;
  const [draft, setDraft] = useState<RuleDraft>(() => toDraft(flag.rule));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [version, setVersion] = useState(0);

  const next = toRule(draft);
  const changes = diffRules(flag.rule, next);

  const save = useCallback(() => {
    setBusy(true);
    setError(undefined);
    saveFlagRule(flag.key, next).then(
      () => {
        setBusy(false);
        setConfirming(false);
        setVersion((v) => v + 1);
        onSaved();
      },
      (e: unknown) => {
        setBusy(false);
        setError(messageFor(e));
      },
    );
  }, [flag.key, next, onSaved]);

  return (
    <div className="backdrop drawer-backdrop">
      <aside className="drawer" role="dialog" aria-label={`Flag ${flag.key}`}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h1 style={{ fontSize: 18 }}>{flag.key}</h1>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <p>{flag.description}</p>
        <p className="muted">
          Owner {flag.owner} · default {String(flag.default)} · remove by {flag.removeBy}
        </p>
        <RuleEditor flag={flag} draft={draft} onChange={setDraft} />
        <button
          type="button"
          className="btn primary"
          disabled={changes.length === 0}
          onClick={() => setConfirming(true)}
        >
          Save
        </button>
        <FlagHistory flagKey={flag.key} version={version} />
      </aside>
      {confirming ? (
        <ConfirmDialog
          title={`Change ${flag.key}?`}
          confirmLabel="Confirm change"
          busy={busy}
          error={error}
          onConfirm={save}
          onCancel={() => setConfirming(false)}
        >
          <dl className="diff">
            {changes.map((change) => (
              <div key={change.field} style={{ display: 'contents' }}>
                <dt>{change.field}</dt>
                <dd style={{ margin: 0 }}>
                  {change.from} → {change.to}
                </dd>
              </div>
            ))}
          </dl>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
