import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { copyOrUndefined } from '../src/i18n/copy';
import { csvIssueText } from '../src/i18n/csvIssues';

const SOURCES = ['pipeline/brokercsv.py', 'firm/journal_csv.py'].map((f) =>
  resolve(__dirname, '../../../services/document-service/src/docscan', f),
);
/** How the parsers name a code: `_fail("x"`, `Issue(row, column, "x")`, `return "x", None`, `("x", None)`, `"x" if`. */
const CODES = [
  /_fail\(\s*"(\w+)"/g,
  /_fail\("\w+" if found else "(\w+)"/g,
  /Issue\([^)]*"([a-z]+(?:_[a-z]+)+)"\)/g,
  /return "(\w+)", None/g,
  /\("(\w+)", None\)/g,
];

function codesOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return CODES.flatMap((pattern) => [...text.matchAll(pattern)].map((m) => m[1] ?? ''));
}

describe('problems of a refused CSV file', () => {
  const codes = [...new Set(SOURCES.flatMap(codesOf))].sort((a, b) => a.localeCompare(b));

  it('has words in both languages for every code the parsers of document-service give', () => {
    expect(codes.length).toBeGreaterThan(25);
    const without = codes.filter(
      (c) => !copyOrUndefined('bg', `csv.issue.${c}`) || !copyOrUndefined('en', `csv.issue.${c}`),
    );
    expect(without).toEqual([]);
  });

  it('says the place and what is wrong, and never shows a code', () => {
    expect(csvIssueText('bg', { row: 0, column: '', code: 'empty_file' })).toBe(
      'Целият файл: файлът е празен',
    );
    expect(csvIssueText('bg', { row: 4, column: '', code: 'wrong_cell_count' })).toBe(
      'Ред 4: броят на клетките е различен от броя на колоните',
    );
    expect(csvIssueText('en', { row: 3, column: 'isin', code: 'invalid_isin' })).toBe(
      'Row 3, column isin: the ISIN code is not valid',
    );
    expect(csvIssueText('bg', { row: 2, column: 'cost', code: 'a_new_code' })).toBe(
      'Ред 2, колона cost: стойността не може да се прочете',
    );
  });
});
