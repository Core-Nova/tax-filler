import type { Language } from '../../../i18n/messages';
import { formatDate } from '../../firm/model/dates';
import type { RecordEnvelope } from './types';

export interface DocumentRow {
  id: string;
  name: string;
  uploaded?: string;
  statusLabel: string;
  tone: RecordEnvelope['status']['tone'];
}

const NAME_KEYS = ['name', 'fileName', 'filename', 'title'];

/** A shared or uploaded document as one card row. */
export function documentRow(record: RecordEnvelope, lang: Language): DocumentRow {
  const data = record.data;
  const key = NAME_KEYS.find((k) => typeof data[k] === 'string' && data[k] !== '');
  const at = record.createdAt;
  return {
    id: record.id,
    name: key ? String(data[key]) : record.id.slice(0, 8),
    ...(at ? { uploaded: formatDate(at, lang) } : {}),
    statusLabel: record.status.label ?? record.status.key,
    tone: record.status.tone,
  };
}

/** The types the upload offers (what document-service reads). */
export const UPLOAD_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;

/** Why a file is not sent, or undefined when it may be: empty, or of a type the service does not take. */
export function fileProblem(file: { type: string; size: number }): 'empty' | 'type' | undefined {
  if (file.size < 1) return 'empty';
  return (UPLOAD_TYPES as readonly string[]).includes(file.type) ? undefined : 'type';
}
