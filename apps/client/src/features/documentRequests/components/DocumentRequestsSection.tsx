import { useMemo } from 'react';
import type { Api } from '../../../api/client';
import type { RequiredDoc } from '../../../documents/types';
import { localText } from '../../../interview/logic';
import { useAuth, useI18n } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { kindsOf } from '../model/documentRequests';
import { DocumentRequestsPanel } from './DocumentRequestsPanel';

/**
 * The documents screen's entry to document requests (N12): nothing unless the flag `accountant.network` is on; the
 * checklist offers the case's own document kinds, titled in the reader's language.
 */
export function DocumentRequestsSection(props: {
  api: Api;
  caseId: string | undefined;
  required: RequiredDoc[];
  revision: number;
  onUpload: (docType: string, title: string) => void;
}) {
  const network = useFlag('accountant.network');
  const { state } = useAuth();
  const { lang } = useI18n();
  const kinds = useMemo(
    () =>
      kindsOf(
        props.required.map((r) => ({
          docType: r.docType,
          title: localText(r.title, lang) || r.docType,
        })),
      ),
    [props.required, lang],
  );
  if (!network || !props.caseId || state.status !== 'signedIn') return null;
  return (
    <DocumentRequestsPanel
      api={props.api}
      caseId={props.caseId}
      acting={Boolean(state.me.acting)}
      kinds={kinds}
      revision={props.revision}
      onUpload={props.onUpload}
    />
  );
}
