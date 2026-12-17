/**
 * DX12b: what Appendix 10 still needed. Contract with the 2026 rule pack (the spouse question L7B, the related-persons help
 * of L9G, the bank certificate only when the spouse leaves the relief) and the details save body (the spouse and the
 * repaired home are echoed as stored, so a save of "Your details" never clears them).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { loadForm, toPutBody } from '../src/features/finish/model/details';
import type { DetailsResponse } from '../src/features/finish/model/types';
import type { LocalText } from '../src/interview/types';
import { CASE } from './finishFixtures';

interface PackQuestion {
  key: string;
  when?: unknown;
  help?: LocalText;
  options?: { value: string }[];
}

const here = dirname(fileURLToPath(import.meta.url));
const packDir = resolve(here, '../../../services/tax-engine/src/main/resources/rulepacks/BG/2026');
const questions = (
  parse(readFileSync(resolve(packDir, 'questions.yaml'), 'utf8')) as { questions: PackQuestion[] }
).questions;
const documents = (
  parse(readFileSync(resolve(packDir, 'documents.yaml'), 'utf8')) as {
    documents: { docType: string; required?: unknown }[];
  }
).documents;
const question = (key: string) => questions.find((q) => q.key === key)!;

describe('rule pack 2026: young-family relief and home repair (DX12b)', () => {
  it('L7B asks whether the spouse claims the relief, right after L7A and only when both are yes', () => {
    const keys = questions.map((q) => q.key);
    expect(keys.indexOf('L7B')).toBe(keys.indexOf('L7A') + 1);
    expect(question('L7B').when).toEqual({ all: [{ eq: ['L7', 'yes'] }, { eq: ['L7A', 'yes'] }] });
    expect(question('L7B').options!.map((o) => o.value)).toEqual(['yes', 'no', 'unsure']);
  });

  it('the bank certificate is required only when the spouse leaves the relief', () => {
    const certificate = documents.find((d) => d.docType === 'mortgage_bank_certificate')!;
    expect(JSON.stringify(certificate.required)).toContain('"L7B","no"');
  });

  it('the related-persons help of L9G follows § 1, т. 3 ДР ДОПК', () => {
    const help = question('L9G').help!;
    expect(help.bg).toContain('§ 1, т. 3 от ДР на ДОПК');
    expect(help.bg).toContain('до трета степен');
    expect(help.bg).toContain('по сватовство до втора степен');
    expect(help.bg).toContain('дарение');
    expect(help.en).toContain('third degree');
    expect(help.en).toContain('made a gift');
  });
});

describe('details save body: spouse and repaired home (DX12b)', () => {
  const spouse = {
    firstName: 'Съпруг',
    lastName: 'Тестов',
    personalId: '******1234',
    loanSignedBy: 'both',
  };
  const repairedHome = { settlement: 'гр. Примерград', postcode: '1000', street: 'ул. Тестова 1' };

  it('echoes both as stored, masked number included', () => {
    const resp: DetailsResponse = { case: CASE, stored: { details: {}, spouse, repairedHome } };
    const loaded = loadForm(resp);
    const body = toPutBody(loaded.form, loaded);
    expect(body.spouse).toEqual(spouse);
    expect(body.repairedHome).toEqual(repairedHome);
  });

  it('sends null when nothing is stored', () => {
    const loaded = loadForm({ case: CASE, stored: { details: {} } });
    const body = toPutBody(loaded.form, loaded);
    expect(body.spouse).toBeNull();
    expect(body.repairedHome).toBeNull();
  });
});
