import type { DocumentTypeInfo } from '@taxfiller/api-types';
import type { ComponentProps } from 'react';
import { CaptureSheet } from '../../../documents/CaptureSheet';
import { ReturnUseNote, useReturnUse } from '../../documentTypes';

type AddSheetProps = ComponentProps<typeof CaptureSheet> & {
  /** The type chosen in the picker; undefined for a tile of the return, which says itself what it is for. */
  type: DocumentTypeInfo | undefined;
};

/** The "add a document" sheet with what the app does with the chosen type; a type that is only kept has nothing to type. */
export function AddSheet({ type, ...sheet }: Readonly<AddSheetProps>) {
  const use = useReturnUse(sheet.caseId, type?.docType);
  return (
    <CaptureSheet
      {...sheet}
      note={type ? <ReturnUseNote caseId={sheet.caseId} type={type} /> : null}
      onlyFile={use === 'keeps'}
    />
  );
}
