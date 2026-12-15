import type { DocumentRequest } from '@taxfiller/api-types';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { Api } from '../../../api/client';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { codeOf } from '../../documents/model/uploadErrors';
import {
  askForDocuments,
  dismissItem,
  listRequests,
  withdrawRequest,
} from '../api/documentRequests';
import { type Kind, type OpenItem, type AskBody, openItems } from '../model/documentRequests';
import { AskForDocuments } from './AskForDocuments';
import { ClientRequestList, SentRequestList } from './RequestLists';

export interface DocumentRequestsPanelProps {
  api: Api;
  caseId: string;
  /** True while an accountant acts for the client: they ask; otherwise the client answers. */
  acting: boolean;
  /** The document kinds of the case, titled in the reader's language (the checklist). */
  kinds: Kind[];
  /** Changes whenever the documents on screen change, so a received item disappears. */
  revision: number;
  onUpload: (docType: string, title: string) => void;
}

/**
 * Document requests on the documents screen (N12, flag `accountant.network`): the accountant acting for the client asks
 * for documents and sees what is still waiting; the client sees "Requested by your accountant" with Upload and
 * "I don't have this". A list that cannot be loaded says so and leaves the rest of the screen alone.
 */
export function DocumentRequestsPanel(props: DocumentRequestsPanelProps) {
  const { api, caseId, acting, kinds, revision, onUpload } = props;
  const { t, errorText } = useI18n();
  const colors = useColors();
  const [requests, setRequests] = useState<DocumentRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [sent, setSent] = useState(false);

  const load = useCallback(async () => {
    try {
      setRequests(await listRequests(api, caseId));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, caseId]);

  useEffect(() => {
    void load();
  }, [load, revision]);

  const run = useCallback(
    async (call: () => Promise<unknown>): Promise<boolean> => {
      setBusy(true);
      setError(undefined);
      try {
        await call();
        await load();
        return true;
      } catch (e) {
        setError(errorText(codeOf(e)));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [errorText, load],
  );

  const ask = useCallback(
    async (body: AskBody) => {
      const ok = await run(() => askForDocuments(api, caseId, body));
      setSent(ok);
      return ok;
    },
    [api, caseId, run],
  );
  const dontHave = useCallback(
    (open: OpenItem) =>
      void run(() =>
        dismissItem(api, { caseId, requestId: open.requestId, itemId: open.item.id }, 'dont_have'),
      ),
    [api, caseId, run],
  );
  const withdraw = useCallback(
    (requestId: string) => void run(() => withdrawRequest(api, caseId, requestId)),
    [api, caseId, run],
  );
  const titleOf = useCallback(
    (docType: string) => kinds.find((k) => k.docType === docType)?.title ?? docType,
    [kinds],
  );

  if (failed) {
    return (
      <Text color={colors.warning} testID="requests-load-failed">
        {t('requests.loadFailed')}
      </Text>
    );
  }
  if (!requests) return null;
  if (!acting) {
    return (
      <View style={{ gap: space.sm }}>
        {error ? (
          <Text color={colors.error} accessibilityRole="alert" testID="requests-error">
            {error}
          </Text>
        ) : null}
        <ClientRequestList
          items={openItems(requests)}
          titleOf={titleOf}
          onUpload={onUpload}
          onDontHave={dontHave}
        />
      </View>
    );
  }
  return (
    <View style={{ gap: space.md }}>
      {sent ? (
        <Text aria-live="polite" color={colors.textSecondary} testID="requests-sent-done">
          {t('requests.ask.sent')}
        </Text>
      ) : null}
      <SentRequestList requests={requests} titleOf={titleOf} onWithdraw={withdraw} />
      <AskForDocuments kinds={kinds} busy={busy} error={error} onSend={ask} />
    </View>
  );
}
