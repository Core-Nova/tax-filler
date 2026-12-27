import type { DocumentTypeInfo, RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useMemo, useState } from 'react';
import { useAuth, useI18n } from '../../../providers';
import { type TypesState, bookOf, useDocumentTypes } from '../../documentTypes';
import { fileTypeCalls } from '../api/fileTypeCalls';
import { setTypeCall } from '../model/fileTypes';

/** The outcome of setting a type on several files; a file that was refused keeps what it had. */
interface TypeOutcome {
  done: number;
  /** The names of the files whose type was not set. */
  failed: string[];
}

type Calls = ReturnType<typeof fileTypeCalls>;

function setOne(calls: Calls, record: RecordEnvelope, type: DocumentTypeInfo) {
  const call = setTypeCall(record, type);
  return call.via === 'sort'
    ? calls.sort(record.id, record.version, call.body)
    : calls.setType(record.id, record.version, call.body);
}

/** One after the other: a file changed by someone else, or locked, does not stop the rest. */
async function setAll(calls: Calls, records: RecordEnvelope[], type: DocumentTypeInfo) {
  const outcome: TypeOutcome = { done: 0, failed: [] };
  for (const record of records) {
    try {
      await setOne(calls, record, type);
      outcome.done += 1;
    } catch {
      outcome.failed.push((record.data as { name?: string }).name ?? record.id);
    }
  }
  return outcome;
}

export interface FileTypes {
  types: TypesState;
  /** Files are being chosen for one press that sets the type of them all. */
  selecting: boolean;
  selected: ReadonlySet<string>;
  /** The group of types the list is cut down to; '' for all. */
  group: string;
  setGroup: (group: string) => void;
  startSelecting: () => void;
  stopSelecting: () => void;
  toggle: (id: string) => void;
  selectAll: (ids: string[]) => void;
  /** The files the open picker is for; null while it is closed. */
  picking: RecordEnvelope[] | null;
  pickFor: (records: RecordEnvelope[]) => void;
  closePicker: () => void;
  apply: (type: DocumentTypeInfo) => void;
  busy: boolean;
  outcome: TypeOutcome | null;
}

/** The types of the files on screen: the picker for one or several of them, and the group the list shows (TX21). */
export function useFileTypes(onDone: () => void): FileTypes {
  const { api } = useAuth();
  const { lang } = useI18n();
  const types = useDocumentTypes('firm');
  const calls = useMemo(() => fileTypeCalls(api, lang), [api, lang]);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [group, setGroup] = useState('');
  const [picking, setPicking] = useState<RecordEnvelope[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<TypeOutcome | null>(null);

  const stopSelecting = useCallback(() => {
    setSelecting(false);
    setSelected(new Set());
  }, []);
  const toggle = useCallback((id: string) => {
    setSelected((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const apply = useCallback(
    (type: DocumentTypeInfo) => {
      if (!picking || busy) return;
      setBusy(true);
      void setAll(calls, picking, type).then((result) => {
        setBusy(false);
        setOutcome(result);
        setPicking(null);
        stopSelecting();
        if (result.done > 0) onDone();
      });
    },
    [picking, busy, calls, stopSelecting, onDone],
  );
  return {
    types,
    selecting,
    selected,
    group: bookOf(types) ? group : '',
    setGroup,
    startSelecting: () => {
      setOutcome(null);
      setSelecting(true);
    },
    stopSelecting,
    toggle,
    selectAll: (ids) => {
      setSelected(new Set(ids));
    },
    picking,
    pickFor: (records) => {
      setOutcome(null);
      setPicking(records);
    },
    closePicker: () => {
      setPicking(null);
    },
    apply,
    busy,
    outcome,
  };
}
