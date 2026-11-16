import { useState } from 'react';
import { useFlagList } from '../hooks/useFlags';
import { FlagDrawer } from './FlagDrawer';
import { FlagTable } from './FlagTable';

/** The feature flags screen: the table, and the drawer of the flag being edited. */
export function FlagsScreen({ today = new Date() }: { today?: Date }) {
  const { state, reload } = useFlagList();
  const [openKey, setOpenKey] = useState<string | undefined>();

  if (state.status === 'loading') return <p className="muted">Loading flags.</p>;
  if (state.status === 'failed') return <p className="error">{state.message}</p>;
  const open = state.data.flags.find((item) => item.flag.key === openKey);
  return (
    <>
      <h1>Feature flags</h1>
      <p className="muted">
        Environment {state.data.environment}. Flags never decide who may see data; they switch
        behaviour.
      </p>
      <FlagTable flags={state.data.flags} today={today} onOpen={setOpenKey} />
      {open ? (
        <FlagDrawer
          // a fresh editor per flag, and again after a save changed the rule
          key={`${open.flag.key}:${JSON.stringify(open.flag.rule)}`}
          item={open}
          onClose={() => setOpenKey(undefined)}
          onSaved={reload}
        />
      ) : null}
    </>
  );
}
