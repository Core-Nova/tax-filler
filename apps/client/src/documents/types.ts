/** Shapes of the documents contract (contracts/documents/README.md, contracts/openapi/document.yaml). */
import type {
  Document as ApiDocument,
  DocumentFieldOption as ApiDocumentFieldOption,
  DocumentFields as ApiDocumentFields,
  DocumentValues as ApiDocumentValues,
  Proposal as ApiProposal,
  ProposalField as ApiProposalField,
  ProposalWarning as ApiProposalWarning,
  RequiredDocument as ApiRequiredDocument,
  UploadTicket as ApiUploadTicket,
} from '@taxfiller/api-types';

export type DocStatus =
  | 'awaiting_upload'
  | 'uploaded'
  | 'queued'
  | 'reading'
  | 'done'
  | 'needs_review'
  | 'unknown'
  | 'failed'
  | 'rejected';

/** One entry of "which documents you need", from tax-engine through filing-service (`RequiredDocument` in bff.yaml). */
export type RequiredDoc = Omit<ApiRequiredDocument, 'because'> &
  Pick<Partial<ApiRequiredDocument>, 'because'>;

/** One document of the page list (`Document` in bff.yaml); the app tolerates values it does not know. */
export type DocItem = Omit<ApiDocument, 'status' | 'source' | 'proposalStatus'> & {
  /** Unknown strings are tolerated: they are shown as "could not read". */
  status: DocStatus | (string & {});
  /** `SCANNED` or `TYPED`, when filing-service knows the document. */
  source?: 'SCANNED' | 'TYPED' | (string & {});
  proposalStatus?: 'proposed' | 'confirmed' | 'failed' | (string & {});
};

export interface DocumentsResponse {
  required: RequiredDoc[];
  documents: DocItem[];
  /** One of the two services did not answer; the other half is shown. */
  partial?: boolean;
}

/** `UploadTicket` of contracts/openapi/bff.yaml. */
export type UploadTicket = ApiUploadTicket;

/** One choice of a `choice` field. */
export type FieldOption = ApiDocumentFieldOption;

/**
 * One field of a proposal (`Proposal.fields` in bff.yaml). `type` is open (anything unknown is a text input); what the
 * scanner may leave out (label, page, box) or the type does not need (required) is optional, a missing value is null.
 */
export type ProposalField = Pick<ApiProposalField, 'key' | 'confidence'> &
  Partial<Omit<ApiProposalField, 'key' | 'confidence' | 'value' | 'page' | 'bbox'>> & {
    /** Absent or null when the scanner found nothing. */
    value?: string | boolean | null;
    /** The allowed values of a `choice` field. */
    options?: FieldOption[] | undefined;
    /** The document type needs a value here; a typed document cannot be saved without it. */
    required?: boolean | undefined;
    /** Zero-based page and the box on it (x0, y0, x1, y1), both relative to the page image. */
    page?: number | null;
    bbox?: number[] | null;
  };
export type ProposalWarning = ApiProposalWarning;
export type Proposal = Pick<ApiProposal, 'docType'> &
  Partial<Omit<ApiProposal, 'docType' | 'fields' | 'warnings'>> & {
    fields: ProposalField[];
    warnings?: ProposalWarning[];
  };

export type TileState =
  | 'needed'
  | 'optional'
  | 'slow'
  | 'uploading'
  | 'reading'
  | 'check'
  | 'done'
  | 'failed'
  | 'manual'
  /** Read as another type than the tile's: the person says where it stays (placement.ts). */
  | 'sort'
  /** Kept on this tile though read as another type: its values are typed. */
  | 'type'
  /** A type the return takes nothing from: the document is only kept. */
  | 'kept';

/** `GET .../documents/fields/{docType}`: the fields of a document type, to type one by hand. */
export type DocumentFieldsResponse = Omit<ApiDocumentFields, 'fields' | 'scanned'> & {
  scanned?: boolean;
  fields: Array<Pick<ProposalField, 'key' | 'label' | 'type' | 'options'> & { required?: boolean }>;
};

/** `GET .../documents/{id}/values`: what is stored for one document, to edit it. */
export type DocumentValues = Omit<ApiDocumentValues, 'source'> & {
  source: 'SCANNED' | 'TYPED' | (string & {});
};
