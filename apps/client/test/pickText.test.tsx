// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { FoundText } from '../src/documents/FoundText';
import { distinctFound, targetFor, writtenValue } from '../src/documents/pickText';
import { buildTiles } from '../src/documents/logic';
import type { ProposalField } from '../src/documents/types';
import { renderDom } from './dom';

const label = (s: string) => ({ bg: s, en: s });
const field = (key: string, type: string): ProposalField => ({
  key,
  type,
  label: label(key),
  value: null,
  confidence: 0,
});
const FIELDS = [
  field('payer', 'text'),
  field('day', 'date'),
  field('income', 'money'),
  field('tax', 'money'),
  field('main', 'checkbox'),
];
const found = (kind: string, value: string, name: string) => ({
  kind,
  value,
  label: name,
  confidence: 0.9,
  page: 0,
  bbox: null,
});
const TEXT = {
  documentId: '00000000-0000-4000-8000-000000000001',
  version: 1,
  source: 'ocr' as const,
  lines: [{ page: 0, text: 'Тестова фирма', confidence: 0.9, bbox: [0, 0, 1, 1] }],
  found: [
    found('amount', '1234.56', 'Доход'),
    found('amount', '1234.56', 'Доход'),
    found('amount', '123.45', 'Данък'),
    found('date', '2025-03-05', 'Дата'),
  ],
};

describe('where a tapped value goes', () => {
  it('goes to the first empty input made for it', () => {
    const amount = { kind: 'amount', value: '1.00' };
    expect(targetFor(amount, FIELDS, {}, undefined)?.key).toBe('income');
    expect(targetFor(amount, FIELDS, { income: '5' }, undefined)?.key).toBe('tax');
    expect(targetFor(amount, FIELDS, { income: '5', tax: '6' }, undefined)).toBeUndefined();
  });

  it('goes to the input the person was in, filled or not, unless it cannot hold it', () => {
    const date = { kind: 'date', value: '2025-03-05' };
    expect(targetFor(date, FIELDS, { payer: 'x' }, 'payer')?.key).toBe('payer');
    expect(targetFor(date, FIELDS, {}, 'income')?.key).toBe('day');
    expect(targetFor(date, FIELDS, {}, 'main')?.key).toBe('day');
  });

  it('writes an amount as the person does', () => {
    const picked = { kind: 'amount', value: '1234.56' };
    expect(writtenValue(picked, field('income', 'money'), 'bg')).toMatch(/,56$/);
  });

  it('offers a repeated value once', () => {
    expect(distinctFound(TEXT)).toHaveLength(3);
  });
});

function Form() {
  const [inputs, setInputs] = useState<Record<string, string>>({});
  return (
    <>
      <FoundText
        text={TEXT}
        fields={FIELDS}
        inputs={inputs}
        focused={undefined}
        onFill={(key, value) => {
          setInputs((s) => ({ ...s, [key]: value }));
        }}
      />
      <output data-testid="inputs">{JSON.stringify(inputs)}</output>
    </>
  );
}

describe('FoundText', () => {
  it('fills the inputs one after the other and says where each value went', () => {
    renderDom(<Form />);
    fireEvent.click(screen.getByTestId('found-0'));
    expect(screen.getByTestId('found-status').textContent).toContain('income');
    fireEvent.click(screen.getByTestId('found-1'));
    fireEvent.click(screen.getByTestId('found-2'));
    fireEvent.click(screen.getByTestId('found-lines'));
    fireEvent.click(screen.getByTestId('found-line-0'));
    const inputs = JSON.parse(screen.getByTestId('inputs').textContent) as Record<string, string>;
    expect(inputs.tax).toMatch(/^123[,.]45$/);
    expect(inputs).toMatchObject({ day: '2025-03-05', payer: 'Тестова фирма' });
    // every amount input is filled: the person has to choose one
    fireEvent.click(screen.getByTestId('found-0'));
    expect(screen.getByTestId('found-status').textContent).not.toContain('income');
  });

  it('shows nothing without text', () => {
    renderDom(
      <FoundText
        text={undefined}
        fields={FIELDS}
        inputs={{}}
        focused={undefined}
        onFill={() => undefined}
      />,
    );
    expect(screen.queryByTestId('found-text')).toBeNull();
  });
});

it('an unrecognised photo stays on the tile it was added to', () => {
  const required = [{ docType: 'donation', required: true, title: label('Дарение') }];
  const doc = { documentId: 'd1', status: 'unknown', docType: 'unknown', typeHint: 'donation' };
  const tiles = buildTiles(required, [doc]);
  expect(tiles.map((x) => [x.key, x.state])).toEqual([['donation:0', 'failed']]);
});
