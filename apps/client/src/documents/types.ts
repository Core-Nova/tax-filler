/** Shapes of the documents contract (contracts/documents/README.md, contracts/openapi/document.yaml). */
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
}

export interface DocumentsResponse {
  required: RequiredDoc[];
  documents: DocItem[];
  /** One of the two services did not answer; the other half is shown. */
  partial?: boolean;
}

export interface UploadTicket {
  documentId: string;
  uploadUrl: string;
  method: string;
  headers: Record<string, string>;
  expiresInSeconds?: number;
}

export interface ProposalField {
  key: string;
  label?: LocalText;
  /** money, percent, number, date, text, ... Anything unknown is a text input. */
  type?: string;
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
