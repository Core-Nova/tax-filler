/**
 * The calls of the broker CSV card (K19, flag `documents.broker_csv`): the template, the import and the bulk confirm.
 * Holds what the card shows: a status line (a copy key and its values), the issues of a refused file and the documents
 * still to confirm. Never logs or keeps a value from the file.
 */
import { useCallback, useState } from 'react';
import { type Api, ApiError } from '../../../api/client';
import type { CsvIssue } from '../../../i18n/csvIssues';
import { usePlatform } from '../../../platform';
import type { PlatformAdapters } from '../../../platform/types';
import {
  CSV_TYPES,
  type ConfirmTally,
  EMPTY_TALLY,
  TEMPLATE_NAME,
  addSlice,
  brokerFileProblem,
  issuesOf,
  slices,
} from '../model/brokerCsv';

export interface BrokerNotice {
  key: string;
  values?: Record<string, string>;
  error?: boolean;
}

interface Args {
  api: Api;
  caseId: () => string | undefined;
  /** After an import or a confirm: the documents list reads again. */
  onChanged: () => void;
}

/** The status line of a refused import. */
function importFailure(e: unknown): { notice: BrokerNotice; issues: CsvIssue[] } {
  if (e instanceof ApiError && e.code === 'broker_csv_invalid') {
    return {
      notice: { key: 'documents.brokerCsv.refused', error: true },
      issues: issuesOf(e.details),
    };
  }
  const key =
    e instanceof ApiError && e.status === 413
      ? 'documents.brokerCsv.tooLarge'
      : 'documents.brokerCsv.failed';
  return { notice: { key, error: true }, issues: [] };
}

/** The status line after a bulk confirm over every slice. */
function confirmNotice(t: ConfirmTally): BrokerNotice {
  if (t.waiting.length > 0) {
    return {
      key: 'documents.brokerCsv.waiting',
      values: { confirmed: String(t.confirmed), waiting: String(t.waiting.length) },
    };
  }
  if (t.refused > 0) {
    return {
      key: 'documents.brokerCsv.partly',
      values: { confirmed: String(t.confirmed), refused: String(t.refused) },
    };
  }
  return { key: 'documents.brokerCsv.confirmed', values: { count: String(t.confirmed) } };
}

/** The template on the web is a download; on a phone it goes to the share sheet as text. */
async function handTemplate(platform: PlatformAdapters, text: string, title: string) {
  if (platform.files.saveBlob) {
    return platform.files.saveBlob(TEMPLATE_NAME, new Blob([text], { type: 'text/csv' }));
  }
  const result = await platform.share.share({ title, text });
  return result !== 'unavailable';
}

export function useBrokerCsv({ api, caseId, onChanged }: Args) {
  const platform = usePlatform();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<BrokerNotice | null>(null);
  const [issues, setIssues] = useState<CsvIssue[]>([]);
  const [pending, setPending] = useState<string[]>([]);

  const template = useCallback(
    async (title: string) => {
      try {
        const ok = await handTemplate(platform, await api.brokerCsvTemplate(), title);
        if (!ok) setNotice({ key: 'documents.brokerCsv.templateFailed', error: true });
      } catch {
        setNotice({ key: 'documents.brokerCsv.templateFailed', error: true });
      }
    },
    [api, platform],
  );

  const pick = useCallback(async () => {
    const id = caseId();
    const file = await platform.files.pickFile({ accept: CSV_TYPES });
    if (!file || !id) return;
    const problem = brokerFileProblem(file);
    setIssues([]);
    if (problem) {
      setNotice({ key: `documents.brokerCsv.file.${problem}`, error: true });
      return;
    }
    setBusy(true);
    try {
      const found = await api.importBrokerCsv(id, file.blob);
      setPending(found.documents.map((d) => d.documentId));
      const key =
        found.created === 0 ? 'documents.brokerCsv.again' : 'documents.brokerCsv.imported';
      setNotice({ key, values: { count: String(found.count) } });
      onChanged();
    } catch (e) {
      const failed = importFailure(e);
      setNotice(failed.notice);
      setIssues(failed.issues);
    } finally {
      setBusy(false);
    }
  }, [api, caseId, onChanged, platform]);

  const confirmAll = useCallback(async () => {
    const id = caseId();
    if (!id || pending.length === 0) return;
    setBusy(true);
    let tally = EMPTY_TALLY;
    try {
      for (const slice of slices(pending)) {
        tally = addSlice(tally, await api.confirmManyProposals(id, slice));
      }
      setPending(tally.waiting);
      setNotice(confirmNotice(tally));
      onChanged();
    } catch {
      setNotice({ key: 'documents.brokerCsv.confirmFailed', error: true });
    } finally {
      setBusy(false);
    }
  }, [api, caseId, onChanged, pending]);

  return { busy, notice, issues, pending, template, pick, confirmAll };
}
