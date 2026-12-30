/**
 * Contract test between the 2026 rule pack and the client (contracts/questions/README.md).
 * The rule pack is the source of truth; this test fails when a question no longer fits what the
 * client renders natively or what the API accepts.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Synthetic } from '@taxfiller/test-data';
import { parse } from 'yaml';
import { isHealthQuestion, noneValueFor } from '../src/features/account/model/healthConsent';
import { rendererFor, toAnswerValue } from '../src/interview/logic';
import type { LocalText, Question } from '../src/interview/types';

interface PackOption {
  value: string;
  label: LocalText;
  exclusive?: boolean;
}

interface PackQuestion extends Question {
  when?: Record<string, unknown>;
  placeholder?: LocalText;
  options?: PackOption[];
}

interface RulePack {
  taxYear: number;
  version: string;
  currency: string;
  questions: PackQuestion[];
  outcomes: { key: string; reason: string; needsReturn: boolean }[];
}

const here = dirname(fileURLToPath(import.meta.url));
const packPath = resolve(
  here,
  '../../../services/tax-engine/src/main/resources/rulepacks/BG/2026/questions.yaml',
);
const pack = parse(readFileSync(packPath, 'utf8')) as RulePack;
const questions = pack.questions;

const KEY_PATTERN = /^[A-Za-z0-9_]{1,40}$/;
const NATIVE_TYPES = [
  'SINGLE',
  'MULTI',
  'MONEY',
  'NUMBER',
  'PERCENT',
  'COUNTRY',
  'TEXT',
  'DATE',
  'IDENTIFIER',
];

function isFilled(t: LocalText | undefined): boolean {
  return Boolean(t && typeof t.bg === 'string' && t.bg.trim() !== '' && t.en?.trim());
}

/** A valid input a user could type or pick for the question, in the form the UI produces. */
function typicalInput(q: PackQuestion): unknown {
  switch (q.type) {
    case 'SINGLE':
      return q.options![0]!.value;
    case 'MULTI':
      return [q.options![0]!.value];
    case 'MONEY':
      return '1234.5';
    case 'NUMBER':
      return String(Math.max(q.min ?? 1, 1));
    case 'PERCENT':
      return '50';
    case 'COUNTRY':
      return 'DE';
    case 'IDENTIFIER':
      return new Synthetic(1).egn();
    case 'DATE':
      return { day: '5', month: '3', year: '2026' };
    default:
      return 'Typical answer';
  }
}

describe('rule pack 2026 is readable', () => {
  it('has a questions list with metadata', () => {
    expect(pack.taxYear).toBe(2026);
    expect(pack.version).toMatch(/^\d{4}\.\d+\.\d+$/);
    expect(questions.length).toBeGreaterThan(0);
  });
});

describe('rulepack contract', () => {
  it('every question type is rendered natively (TEXT is the only text question)', () => {
    const violations = questions
      .filter(
        (q) =>
          !NATIVE_TYPES.includes(q.type) || (q.type !== 'TEXT' && rendererFor(q.type) === 'text'),
      )
      .map((q) => `${q.key}: type ${q.type}`);
    expect(violations).toEqual([]);
  });

  it('question keys match the API pattern and are unique', () => {
    const badKeys = questions.filter((q) => !KEY_PATTERN.test(q.key)).map((q) => q.key);
    expect(badKeys).toEqual([]);
    const keys = questions.map((q) => q.key);
    const duplicates = keys.filter((k, i) => keys.indexOf(k) !== i);
    expect(duplicates).toEqual([]);
  });

  it('SINGLE and MULTI have at least two options, each with a value and both labels', () => {
    const violations: string[] = [];
    for (const q of questions.filter((x) => x.type === 'SINGLE' || x.type === 'MULTI')) {
      const options = q.options ?? [];
      if (options.length < 2) violations.push(`${q.key}: ${options.length} option(s)`);
      for (const o of options) {
        if (typeof o.value !== 'string' || o.value === '')
          violations.push(`${q.key}: option without value`);
        if (!isFilled(o.label)) violations.push(`${q.key}: option ${o.value} without both labels`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('MONEY questions have no options', () => {
    const withOptions = questions
      .filter((q) => q.type === 'MONEY' && q.options !== undefined)
      .map((q) => q.key);
    expect(withOptions).toEqual([]);
  });

  it('every text, help and placeholder has non-empty bg and en', () => {
    const violations: string[] = [];
    for (const q of questions) {
      if (!isFilled(q.text)) violations.push(`${q.key}: text`);
      if (q.help !== undefined && !isFilled(q.help)) violations.push(`${q.key}: help`);
      if (q.placeholder !== undefined && !isFilled(q.placeholder)) {
        violations.push(`${q.key}: placeholder`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('toAnswerValue turns a typical valid input into the value the contract describes', () => {
    const violations: string[] = [];
    for (const q of questions) {
      const result = toAnswerValue(q, typicalInput(q) as never);
      if (!('ok' in result)) {
        violations.push(`${q.key} (${q.type}): ${result.error}`);
        continue;
      }
      const v = result.ok;
      switch (q.type) {
        case 'SINGLE':
          if (typeof v !== 'string') violations.push(`${q.key}: SINGLE not a string`);
          break;
        case 'MULTI':
          if (!Array.isArray(v) || v.length === 0) violations.push(`${q.key}: MULTI not an array`);
          break;
        case 'MONEY':
          if (typeof v !== 'string' || !/^-?\d+\.\d{1,2}$/.test(v)) {
            violations.push(`${q.key}: MONEY ${String(v)} is not a dot decimal string`);
          }
          break;
        case 'NUMBER':
          if (typeof v !== 'number' || !Number.isInteger(v))
            violations.push(`${q.key}: NUMBER not an integer`);
          break;
        case 'PERCENT':
          if (
            !(typeof v === 'number' && Number.isInteger(v)) &&
            !(typeof v === 'string' && /^-?\d+\.\d+$/.test(v))
          ) {
            violations.push(
              `${q.key}: PERCENT ${String(v)} is neither an integer nor a decimal string`,
            );
          }
          break;
        case 'COUNTRY':
          if (typeof v !== 'string' || !/^[A-Z]{2}$/.test(v))
            violations.push(`${q.key}: COUNTRY not ISO alpha-2`);
          break;
        case 'IDENTIFIER':
          if (typeof v !== 'string' || !/^\d{9,13}$/.test(v))
            violations.push(`${q.key}: IDENTIFIER not a digit string`);
          break;
        case 'DATE':
          if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v))
            violations.push(`${q.key}: DATE not YYYY-MM-DD`);
          break;
        case 'TEXT':
          if (typeof v !== 'string') violations.push(`${q.key}: TEXT not a string`);
          break;
        default:
          violations.push(`${q.key}: unexpected type ${q.type}`);
      }
    }
    expect(violations).toEqual([]);
  });
});

describe('a pack that uses the IDENTIFIER type is accepted', () => {
  const identifier: PackQuestion = {
    key: 'I1',
    block: 'person',
    type: 'IDENTIFIER',
    kinds: ['EGN', 'LNCH', 'EIK'],
    text: { bg: 'Номер?', en: 'Number?' },
  };

  it('is rendered natively and its typical input converts to a digit string', () => {
    expect(NATIVE_TYPES).toContain(identifier.type);
    expect(rendererFor(identifier.type)).toBe('identifier');
    expect(toAnswerValue(identifier, typicalInput(identifier) as never)).toEqual({
      ok: new Synthetic(1).egn(),
    });
  });

  it('a wrong number comes back as an error code, never as a value', () => {
    expect(toAnswerValue(identifier, '1234567890')).toHaveProperty('error');
  });
});

interface PackDocument {
  docType: string;
  title: LocalText;
  help: LocalText;
  retired?: boolean;
}

const documentsPath = resolve(
  here,
  '../../../services/tax-engine/src/main/resources/rulepacks/BG/2026/documents.yaml',
);
const documentRules = parse(readFileSync(documentsPath, 'utf8')) as { documents: PackDocument[] };
const documentByType = new Map(documentRules.documents.map((d) => [d.docType, d]));

describe('questions changed by DX16', () => {
  it('F1 is multi choice with the kinds of DX07, and the farming follow-up reads it as a list', () => {
    const f1 = questions.find((q) => q.key === 'F1')!;
    expect(f1.type).toBe('MULTI');
    expect(f1.options!.map((o) => o.value)).toEqual([
      'civil',
      'profession',
      'lawyer',
      'craft',
      'royalties',
      'farming',
    ]);
    expect(questions.find((q) => q.key === 'F1A')!.when).toEqual({ includes: ['F1', 'farming'] });
  });

  it('the other income path has its own block and questions', () => {
    const o1 = questions.find((q) => q.key === 'O1')!;
    expect(o1.block).toBe('other');
    expect(o1.type).toBe('MULTI');
    const s1 = questions.find((q) => q.key === 'S1')!;
    expect(s1.options!.map((o) => o.value)).toContain('other_sources');
  });
});

describe('document help the client shows (DX19)', () => {
  it('every listed document has a title and help in both languages', () => {
    const violations = documentRules.documents
      .filter((d) => !isFilled(d.title) || !isFilled(d.help))
      .map((d) => d.docType);
    expect(violations).toEqual([]);
  });

  it('the employer certificate points to the NRA statement, which says how to get it', () => {
    const certificate = documentByType.get('sb_45_1')!;
    expect(certificate.help.bg).toContain('справката на НАП');
    expect(certificate.help.en).toContain('NRA statement');
    const nra = documentByType.get('nra_income_statement')!;
    expect(nra.help.bg).toMatch(/ПИК/);
    expect(nra.help.bg).toMatch(/КЕП/);
    expect(nra.help.en).toMatch(/PIK/);
    expect(nra.help.en).toMatch(/KEP/);
  });

  it('there is no payslip document type: payslips are not a source for the return', () => {
    expect(documentRules.documents.some((d) => /payslip|fish/i.test(d.docType))).toBe(false);
  });
});

describe('outcomes', () => {
  it('every outcome has a reason the client has a screen for, and it fits needsReturn', () => {
    expect(pack.outcomes.length).toBeGreaterThan(0);
    for (const o of pack.outcomes) {
      expect(['noReturn', 'notCovered', 'handoff'], o.key).toContain(o.reason);
      expect(o.reason === 'noReturn', o.key).toBe(!o.needsReturn);
    }
  });
});

describe('health-data marks (V35)', () => {
  it('the disability questions are marked, and declining answers an option that means none', () => {
    const marked = questions.filter((q) => isHealthQuestion(q));
    expect(marked.map((q) => q.key)).toEqual(['L2', 'L3']);
    for (const q of marked) {
      const none = noneValueFor(q);
      expect(none, q.key).toBe('no');
      expect(
        q.options?.map((o) => o.value),
        q.key,
      ).toContain(none);
    }
  });
});
