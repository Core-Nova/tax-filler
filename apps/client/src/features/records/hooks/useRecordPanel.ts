import type { RecordEnvelope, RecordAction } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import type { ActionButton } from '../model/actions';
import { type Draft, fromDraft, invalidKeys, mergePatch, toDraft } from '../model/diff';
import type { FieldSpec, Outcome, PanelProblem, Patch } from '../model/types';

export type PanelMode = 'view' | 'edit' | 'review' | 'action';

export interface PanelHandlers {
  onSave: (patch: Patch, version: number) => Promise<Outcome>;
  onAction: (
    action: RecordAction,
    input: Record<string, string>,
    version: number,
  ) => Promise<Outcome>;
}

/** State of the record panel: which step is open, the typed text, the busy flag and the last problem. */
export function useRecordPanel(record: RecordEnvelope, fields: FieldSpec[], on: PanelHandlers) {
  const [mode, setMode] = useState<PanelMode>('view');
  const [draft, setDraft] = useState<Draft>({});
  const [invalid, setInvalid] = useState<string[]>([]);
  const [pending, setPending] = useState<ActionButton | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PanelProblem | null>(null);
  const [done, setDone] = useState<'saved' | 'action' | null>(null);

  const reset = useCallback(() => {
    setMode('view');
    setPending(null);
    setInvalid([]);
    setProblem(null);
  }, []);

  const finish = useCallback((outcome: Outcome, kind: 'saved' | 'action') => {
    setBusy(false);
    if (outcome.ok) {
      setMode('view');
      setPending(null);
      setProblem(null);
      setDone(kind);
    } else {
      setProblem(outcome.problem);
    }
  }, []);

  const startEdit = useCallback(() => {
    setDraft(toDraft(record.data, fields));
    setProblem(null);
    setDone(null);
    setMode('edit');
  }, [record.data, fields]);

  const setField = useCallback((key: string, text: string) => {
    setDraft((d) => ({ ...d, [key]: text }));
  }, []);

  const review = useCallback(() => {
    const bad = invalidKeys(draft, fields);
    setInvalid(bad);
    if (bad.length === 0) setMode('review');
  }, [draft, fields]);

  const save = useCallback(async () => {
    setBusy(true);
    const patch = mergePatch(record.data, fromDraft(record.data, draft, fields));
    finish(await on.onSave(patch, record.version), 'saved');
  }, [record.data, record.version, draft, fields, on, finish]);

  const startAction = useCallback((button: ActionButton) => {
    setPending(button);
    setInputs({});
    setProblem(null);
    setDone(null);
    setMode('action');
  }, []);

  const runAction = useCallback(async () => {
    const action = record.actions.find((a) => a.key === pending?.key);
    if (!action) return;
    setBusy(true);
    finish(await on.onAction(action, inputs, record.version), 'action');
  }, [record.actions, record.version, pending, inputs, on, finish]);

  const setInput = useCallback((name: string, text: string) => {
    setInputs((v) => ({ ...v, [name]: text }));
  }, []);

  return {
    mode,
    draft,
    invalid,
    pending,
    inputs,
    busy,
    problem,
    done,
    reset,
    startEdit,
    setField,
    review,
    save,
    startAction,
    runAction,
    setInput,
    backToEdit: useCallback(() => setMode('edit'), []),
  };
}
