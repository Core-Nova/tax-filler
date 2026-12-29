import { copy, copyOrUndefined } from './copy';
import type { Language } from './messages';
import './csvCatalog';

/** One problem of a refused CSV file: its place and a code, never the text of a cell. */
export interface CsvIssue {
  /** The line in the file (1 = the headings); 0 is the whole file. */
  row: number;
  column: string;
  code: string;
}

/** The problem as a sentence with its place; a code this version does not know is said in general words. */
export function csvIssueText(lang: Language, issue: CsvIssue): string {
  const what = copyOrUndefined(lang, `csv.issue.${issue.code}`) ?? copy(lang, 'csv.issue.unknown');
  if (issue.row === 0) return copy(lang, 'csv.issue.at.file', { what });
  const row = String(issue.row);
  return issue.column === ''
    ? copy(lang, 'csv.issue.at.row', { row, what })
    : copy(lang, 'csv.issue.at.cell', { row, column: issue.column, what });
}
