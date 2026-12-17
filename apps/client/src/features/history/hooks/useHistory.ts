import type { CaseTimeline, VersionComparison } from '@taxfiller/api-types';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../providers';
import { codeOf, useCaseData } from '../../finish/hooks/useCaseData';
import { compareVersions, fetchHistory, restoreVersion } from '../api/history';
import {
  type VersionPair,
  defaultSelection,
  pairOf,
  pointsOf,
  restoreTarget,
  toggleSelection,
} from '../model/history';

export type CompareState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; code: string }
  | { status: 'ready'; data: VersionComparison };

export type RestoreState =
  | { status: 'idle' }
  | { status: 'confirm'; version: number }
  | { status: 'busy'; version: number }
  | { status: 'done'; version: number; changed: number }
  | { status: 'error'; code: string };

/** Loads the comparison of [pair] whenever the pair changes; a newer pick wins over an answer still on its way. */
function useComparison(caseId: string | undefined, pair: VersionPair | undefined) {
  const { api } = useAuth();
  const [state, setState] = useState<CompareState>({ status: 'idle' });
  const from = pair?.from;
  const to = pair?.to;
  const load = useCallback(() => {
    if (!caseId || from === undefined || to === undefined) return () => undefined;
    let current = true;
    setState({ status: 'loading' });
    compareVersions(api, caseId, from, to)
      .then((data) => current && setState({ status: 'ready', data }))
      .catch((e: unknown) => current && setState({ status: 'error', code: codeOf(e) }));
    return () => {
      current = false;
    };
  }, [api, caseId, from, to]);
  useEffect(() => {
    if (from === undefined) setState({ status: 'idle' });
    return load();
  }, [load, from]);
  return { state, reload: load };
}

/**
 * The history screen (PV19): the timeline, two picked versions compared, and "restore" with a confirm step. After a
 * restore the timeline loads again and the new version is compared with the one before it.
 */
export function useHistory() {
  const { api } = useAuth();
  const { load, caseId, reload } = useCaseData<CaseTimeline>(fetchHistory, true);
  const timeline = load.status === 'ready' ? load.data : undefined;
  const points = useMemo(() => (timeline ? pointsOf(timeline) : []), [timeline]);
  const [selected, setSelected] = useState<number[] | undefined>(undefined);
  const [restore, setRestore] = useState<RestoreState>({ status: 'idle' });

  useEffect(() => {
    if (selected === undefined && points.length > 0) setSelected(defaultSelection(points));
  }, [points, selected]);

  const picked = selected ?? [];
  const pair = pairOf(picked);
  const comparison = useComparison(caseId, pair);
  const target = timeline ? restoreTarget(pair, timeline) : undefined;

  const toggle = useCallback((version: number) => {
    setRestore({ status: 'idle' });
    setSelected((s) => toggleSelection(s ?? [], version));
  }, []);

  const askRestore = useCallback(() => {
    if (target !== undefined) setRestore({ status: 'confirm', version: target });
  }, [target]);

  const cancelRestore = useCallback(() => setRestore({ status: 'idle' }), []);

  const confirmRestore = useCallback(async () => {
    if (restore.status !== 'confirm' || !caseId || !timeline) return;
    const { version } = restore;
    setRestore({ status: 'busy', version });
    try {
      const res = await restoreVersion(api, caseId, version, timeline.caseVersion);
      setRestore({ status: 'done', version, changed: res.changed });
      await reload(true);
      // after the new timeline is in, so the default pair is picked from it
      setSelected(undefined);
    } catch (e) {
      setRestore({ status: 'error', code: codeOf(e) });
      if (codeOf(e) === 'case_changed') void reload(true);
    }
  }, [api, caseId, reload, restore, timeline]);

  return {
    load,
    reload,
    points,
    picked,
    pair,
    comparison: comparison.state,
    reloadComparison: comparison.reload,
    target,
    restore,
    toggle,
    askRestore,
    cancelRestore,
    confirmRestore: () => void confirmRestore(),
  };
}
