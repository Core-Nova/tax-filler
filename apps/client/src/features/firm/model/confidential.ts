import type { AmlFileData, FileData, RecordEnvelope } from '@taxfiller/api-types';
import type { PanelProblem } from '../../records';
import type { CallNotice } from './callNotice';

/** Why a firm file is confidential (V23): the firm's own mark, or evidence of an anti-money-laundering file. */
type ConfidentialReason = 'firm' | 'aml_evidence';

/** What kind of evidence a file is in an AML file (compliance.yaml `AmlDocumentRef.kind`). */
export const AML_DOCUMENT_KINDS = [
  'id_card',
  'register_extract',
  'ownership_declaration',
  'funds_evidence',
  'other',
] as const;
export type AmlDocumentKind = (typeof AML_DOCUMENT_KINDS)[number];

/** What is sent to attach a file as evidence; `expiresOn` (AF33) only for an identity document. */
export interface AmlDocumentBody {
  documentId: string;
  kind: AmlDocumentKind;
  expiresOn?: string;
}

/** The evidence body to send, or why it cannot be sent yet (`invalid`: the expiry is not a `YYYY-MM-DD` day). */
export type EvidenceBody = { ok: true; body: AmlDocumentBody } | { ok: false };

/**
 * The evidence body of a file. The expiry is optional and kept only for an `id_card` (compliance-service refuses it on
 * other kinds); it drives the expiry alerts (AF33).
 */
export function evidenceBody(
  documentId: string,
  kind: AmlDocumentKind,
  expiresOn: string,
): EvidenceBody {
  const day = expiresOn.trim();
  if (kind !== 'id_card' || day === '') return { ok: true, body: { documentId, kind } };
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`));
  return valid ? { ok: true, body: { documentId, kind, expiresOn: day } } : { ok: false };
}

type Marked = Partial<FileData> & { confidential?: boolean; confidentialReason?: string };

/** Whether the file is confidential and why (`aml_evidence` cannot be taken away). */
export function confidentialOf(record: RecordEnvelope): {
  confidential: boolean;
  reason: ConfidentialReason | undefined;
} {
  const d = record.data as Marked;
  if (d.confidential !== true) return { confidential: false, reason: undefined };
  return {
    confidential: true,
    reason: d.confidentialReason === 'aml_evidence' ? 'aml_evidence' : 'firm',
  };
}

/** An AML file the member can attach evidence to: not yet handed to approval (a locked file takes no change). */
interface AmlChoice {
  id: string;
  version: number;
  clientId: string | undefined;
  statusLabel: string;
}

const LOCKED = ['submitted', 'approved', 'rejected'];

/** The AML files of a list that still take evidence, with the version the write needs. */
export function amlChoices(items: RecordEnvelope[]): AmlChoice[] {
  return items
    .filter((r) => !LOCKED.includes(r.status.key))
    .map((r) => ({
      id: r.id,
      version: r.version,
      clientId: (r.data as Partial<AmlFileData>).clientId,
      statusLabel: r.status.label ?? r.status.key,
    }));
}

/** The line a refused confidential or evidence call gets: the service's own codes first, then the generic ones. */
export function confidentialProblemKey(p: PanelProblem): CallNotice {
  if (p.code === 'confidential_evidence')
    return { key: 'firm.doc.conf.evidenceFixed', reload: true };
  if (p.code === 'file_confidential') return { key: 'firm.doc.conf.noShare', reload: true };
  if (p.code === 'duplicate') return { key: 'firm.doc.conf.duplicate', reload: false };
  if (p.status === 409 || p.status === 428) return { key: 'firm.eng.conflict', reload: true };
  if (p.status === 403) return { key: 'firm.guard.forbidden', reload: false };
  const invalid = p.status === 400 || p.status === 422;
  return { key: invalid ? 'firm.eng.invalid' : 'firm.guard.failed', reload: false };
}
