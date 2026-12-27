import type { HistoryLine, RecordAction, RecordEnvelope, RecordType } from '@taxfiller/api-types';
import type { FieldSpec, Outcome, Patch } from '../../records';

/** What the tabs of a record sheet work with: the record, its history and the calls that change it. */
export interface SheetData {
  type: RecordType;
  record: RecordEnvelope;
  fields: FieldSpec[];
  history: HistoryLine[];
  onSave: (patch: Patch, version: number) => Promise<Outcome>;
  onAction: (
    action: RecordAction,
    input: Record<string, string>,
    version: number,
  ) => Promise<Outcome>;
  onReload: () => void;
}
