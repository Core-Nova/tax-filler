/** Shapes of the documents contract (contracts/documents/README.md, contracts/openapi/document.yaml). */
import type { UploadTicket as ApiUploadTicket } from '@taxfiller/api-types';
import type { LocalText } from '../interview/types';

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

/** One entry of "which documents you need", from tax-engine through filing-service. */
export interface RequiredDoc {
  docType: string;
  required: boolean;
  count?: number;
  title: LocalText;
  help?: LocalText;
  because?: string[];
  /** More documents than `count` may be added (employers, sold properties, donations): "add another". */
  repeatable?: boolean;
  /** The text field that names one document of this type in a list (the server sends its value as `label`). */
  labelField?: string;
}

export interface DocItem {
  documentId: string;
  caseId?: string;
  taxYear?: number;
  /** Unknown strings are tolerated: they are shown as "could not read". */
  status: DocStatus | (string & {});
  docType?: string | null;
  typeHint?: string | null;
  pageCount?: number | null;
  failureReason?: string | null;
  createdAt?: string;
  updatedAt?: string;
  /** Set by the BFF from filing-service: the values were confirmed / typed by hand. */
  confirmed?: boolean;
  typed?: boolean;
  /** `SCANNED` or `TYPED`, when filing-service knows the document. */
  source?: 'SCANNED' | 'TYPED' | (string & {});
  proposalStatus?: 'proposed' | 'confirmed' | 'failed' | (string & {});
  warnings?: ProposalWarning[];
  /** A short name from the type's label field ("Acme Ltd"); absent when none was typed or read. */
  label?: string;
}

export interface DocumentsResponse {
  required: RequiredDoc[];
  documents: DocItem[];
  /** One of the two services did not answer; the other half is shown. */
  partial?: boolean;
}

/** `UploadTicket` of contracts/openapi/bff.yaml. */
export type UploadTicket = ApiUploadTicket;

/** One choice of a `choice` field. */
export interface FieldOption {
  value: string;
  label: LocalText;
}

export interface ProposalField {
  key: string;
  label?: LocalText;
  /** money, percent, number, date, text, choice, ... Anything unknown is a text input. */
  type?: string;
  /** The allowed values of a `choice` field. */
  options?: FieldOption[] | undefined;
  /** The document type needs a value here (filing-service says so); a typed document cannot be saved without it. */
  required?: boolean | undefined;
  value: string | boolean | null;
  confidence: number;
  /** Zero-based page and the box on it (x0, y0, x1, y1), both relative to the page image. */
  page?: number | null;
  bbox?: number[] | null;
}

export interface ProposalWarning {
  code: 'year_mismatch' | (string & {});
  documentYear?: number;
  caseYear?: number;
}

export interface Proposal {
  docType: string;
  fields: ProposalField[];
  warnings?: ProposalWarning[];
}

export type TileState =
  'needed' | 'optional' | 'slow' | 'uploading' | 'reading' | 'check' | 'done' | 'failed' | 'manual';

/** `GET .../documents/fields/{docType}`: the fields of a document type, to type one by hand. */
export interface DocumentFieldsResponse {
  docType: string;
  scanned?: boolean;
  fields: Array<Pick<ProposalField, 'key' | 'label' | 'type' | 'options'> & { required?: boolean }>;
}

/** `GET .../documents/{id}/values`: what is stored for one document, to edit it. */
export interface DocumentValues {
  documentId: string;
  docType: string;
  source: 'SCANNED' | 'TYPED' | (string & {});
  values: Record<string, string | number | boolean | null>;
}
