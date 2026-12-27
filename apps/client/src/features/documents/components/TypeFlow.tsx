import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { type Tile, fill } from '../../../documents/logic';
import { localText } from '../../../interview/logic';
import { useI18n } from '../../../providers';
import { ReturnUseNote, TypeSheet, type TypesState } from '../../documentTypes';
import { codeOf } from '../model/uploadErrors';
import type { Place } from '../hooks/usePlacement';

/** Why the picker is open: to add a document, or to file one under another type. */
export type TypeRequest = { mode: 'add' } | { mode: 'change'; tile: Tile };

interface ChosenType {
  docType: string | undefined;
  title: string;
  type?: DocumentTypeInfo;
}

interface TypeFlowProps {
  request: TypeRequest | null;
  types: TypesState;
  caseId: string;
  place: Place;
  /** What a new document will be; without a type the scan is to recognise it. */
  onAdd: (chosen: ChosenType) => void;
  onClose: () => void;
}

/** The picker of types on the documents page: before a file is added, and to change the type of one that is there. */
export function TypeFlow(props: Readonly<TypeFlowProps>) {
  const { request, types, caseId, place, onAdd, onClose } = props;
  const { t, lang, errorText } = useI18n();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const doc = request?.mode === 'change' ? request.tile.doc : undefined;

  const close = useCallback(() => {
    setProblem(undefined);
    onClose();
  }, [onClose]);

  // files the document that is there under the type
  const change = useCallback(
    (type: DocumentTypeInfo, documentId: string) => {
      setBusy(true);
      setProblem(undefined);
      const title = localText(type.title, lang);
      place(documentId, type.docType, fill(t('doctype.changed'), { title }))
        .then(close, (e: unknown) => {
          setProblem(errorText(codeOf(e)));
        })
        .finally(() => {
          setBusy(false);
        });
    },
    [place, close, errorText, t, lang],
  );

  const read = doc?.docType;
  return (
    <TypeSheet
      visible={request !== null}
      types={types}
      audience="person"
      current={request?.mode === 'change' ? request.tile.docType : undefined}
      recognised={read && read !== 'unknown' ? { docType: read } : undefined}
      confirmLabel={t(doc ? 'doctype.pick.save' : 'doctype.pick.continue')}
      busy={busy}
      {...(problem ? { problem } : {})}
      facts={(type) => <ReturnUseNote caseId={caseId} type={type} />}
      {...(doc
        ? {}
        : {
            onUnsure: () => {
              onAdd({ docType: undefined, title: '' });
            },
          })}
      onPick={(type) => {
        if (doc) change(type, doc.documentId);
        else onAdd({ docType: type.docType, title: localText(type.title, lang), type });
      }}
      onClose={close}
    />
  );
}
