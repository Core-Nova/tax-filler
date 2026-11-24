// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { RepeaterTile } from '../src/components/RepeaterTile';
import { SecondaryButton } from '../src/components/ui';
import { ManualForm } from '../src/documents/ManualForm';
import {
  addAnotherTypes,
  buildManualPayload,
  buildTiles,
  inputsFromValues,
  stateWords,
  tileAction,
  tileDisplayTitle,
  tileMore,
} from '../src/documents/logic';
import type {
  DocItem,
  DocumentFieldsResponse,
  ProposalField,
  RequiredDoc,
} from '../src/documents/types';
import { renderDom } from './dom';

const text = (s: string) => ({ bg: s, en: s });

const EMPLOYER: RequiredDoc = {
  docType: 'sb_45_1',
  required: true,
  count: 1,
  repeatable: true,
  labelField: 'employer_name',
  title: text('Работодател'),
};

const DONATION: RequiredDoc = {
  docType: 'donation',
  required: true,
  repeatable: true,
  labelField: 'recipient_name',
  title: text('Дарение'),
};

const EMPLOYER_FIELDS: DocumentFieldsResponse = {
  docType: 'sb_45_1',
  fields: [
    { key: 'employer_name', type: 'text', label: text('Име на работодателя') },
    { key: 'taxable_income', type: 'money', required: true, label: text('Облагаем доход') },
  ],
};

const DONATION_FIELDS: DocumentFieldsResponse = {
  docType: 'donation',
  fields: [
    { key: 'recipient_name', type: 'text', label: text('Получател') },
    {
      key: 'recipient_class',
      type: 'choice',
      required: true,
      label: text('Вид получател'),
      options: [
        { value: 'low', label: text('до 5%') },
        { value: 'mid', label: text('до 15%') },
        { value: 'high', label: text('до 50%') },
      ],
    },
    { key: 'amount', type: 'money', required: true, label: text('Сума') },
  ],
};

/** An in-memory stand-in for the BFF's document routes: typed documents, their labels, removal. */
class Backend {
  docs: DocItem[] = [];
  values: Record<string, Record<string, string | number | boolean>> = {};
  submitted: { documentId: string; docType: string; fields: Record<string, unknown> }[] = [];
  deleted: string[] = [];
  private seq = 0;
  constructor(private defs: DocumentFieldsResponse) {}

  api = {
    documentFields: async () => this.defs,
    proposal: async () => {
      throw new Error('no proposal');
    },
    documentValues: async (_caseId: string, documentId: string) => ({
      documentId,
      docType: this.defs.docType,
      source: 'TYPED',
      values: this.values[documentId] ?? {},
    }),
    submitManual: async (
      _caseId: string,
      documentId: string,
      body: { docType: string; fields: Record<string, string | number | boolean> },
    ) => {
      this.submitted.push({ documentId, ...body });
      this.values[documentId] = body.fields;
      const label = body.fields[this.labelKey()];
      const rest = this.docs.filter((d) => d.documentId !== documentId);
      const created = this.docs.find((d) => d.documentId === documentId)?.createdAt;
      this.docs = [
        ...rest,
        {
          documentId,
          status: 'done',
          docType: body.docType,
          typed: true,
          createdAt: created ?? `2026-01-01T00:00:${String((this.seq += 1)).padStart(2, '0')}Z`,
          ...(typeof label === 'string' ? { label } : {}),
        },
      ];
      return {};
    },
    deleteDocument: async (_caseId: string, documentId: string) => {
      this.deleted.push(documentId);
      this.docs = this.docs.filter((d) => d.documentId !== documentId);
    },
  };

  private labelKey() {
    return this.defs.docType === 'donation' ? 'recipient_name' : 'employer_name';
  }
}

type FormState = { id?: string; editing: boolean } | null;

/** The documents screen's repeater parts, wired to the backend the way index.tsx wires them. */
function Harness({ backend, type }: { backend: Backend; type: RequiredDoc }) {
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [form, setForm] = useState<FormState>(null);
  const tiles = buildTiles([type], docs);
  const more = addAnotherTypes([type], tiles);
  if (form) {
    return (
      <ManualForm
        caseId="c1"
        docType={type.docType}
        docTitle=""
        existingDocumentId={form.id}
        editing={form.editing}
        onBack={() => setForm(null)}
        onSaved={() => {
          setDocs([...backend.docs]);
          setForm(null);
        }}
        api={backend.api as never}
        lang="bg"
      />
    );
  }
  return (
    <>
      {tiles.map((tile) => (
        <RepeaterTile
          key={tile.key}
          tile={tile}
          title={tileDisplayTitle(tile.title?.bg ?? '', tile)}
          stateLabel={stateWords(tile, tile.state)}
          actionable={tileAction(tile.state) !== 'none'}
          highlighted={false}
          onPress={() => setForm({ editing: false })}
          onEdit={() => setForm({ id: tile.doc?.documentId, editing: true })}
          onRemove={async () => {
            await backend.api.deleteDocument('c1', tile.doc?.documentId ?? '');
            setDocs([...backend.docs]);
          }}
        />
      ))}
      {more.map((r) => (
        <SecondaryButton
          key={r.docType}
          testID={`add-another-${r.docType}`}
          label={`Добави още: ${r.title.bg}`}
          onPress={() => setForm({ editing: false })}
        />
      ))}
    </>
  );
}

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
const labelOf = (testId: string) => screen.getByTestId(testId).getAttribute('aria-label') ?? '';

async function addEmployer(name: string, income: string) {
  await screen.findByTestId('manual-employer_name');
  type('manual-employer_name', name);
  type('manual-taxable_income', income);
  fireEvent.click(screen.getByTestId('manual-save'));
}

describe('J08: several employers', () => {
  it('adds two employers, removes one, and the list renumbers', async () => {
    const backend = new Backend(EMPLOYER_FIELDS);
    renderDom(<Harness backend={backend} type={EMPLOYER} />);

    // one empty slot from the answer "1 employer", and no "add another" while a slot is empty
    expect(labelOf('tile-sb_45_1:0')).toContain('Работодател');
    expect(screen.queryByTestId('add-another-sb_45_1')).toBeNull();

    fireEvent.click(screen.getByTestId('tile-sb_45_1:0'));
    await addEmployer('Test Employer A', '12000');
    await waitFor(() =>
      expect(labelOf('tile-sb_45_1:0')).toContain('Работодател: Test Employer A'),
    );

    // the slot is full: the second employer is added with "add another"
    fireEvent.click(screen.getByTestId('add-another-sb_45_1'));
    await addEmployer('Test Employer B', '8000');
    await waitFor(() => expect(screen.getByTestId('tile-sb_45_1:1')).toBeTruthy());
    expect(labelOf('tile-sb_45_1:0')).toContain('Работодател 1: Test Employer A');
    expect(labelOf('tile-sb_45_1:1')).toContain('Работодател 2: Test Employer B');
    expect(backend.submitted.map((s) => s.fields.taxable_income)).toEqual(['12000.00', '8000.00']);

    // remove the first one: asked in place, answered yes, gone, the other one is now the only one
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0-remove'));
    expect(screen.getByTestId('tile-sb_45_1:0-remove-ask').textContent).toContain(
      'Работодател 1: Test Employer A',
    );
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0-remove-yes'));
    await waitFor(() => expect(screen.queryByTestId('tile-sb_45_1:1')).toBeNull());
    expect(backend.deleted).toEqual([backend.submitted[0]!.documentId]);
    expect(labelOf('tile-sb_45_1:0')).toContain('Работодател: Test Employer B');
    expect(screen.getByTestId('add-another-sb_45_1')).toBeTruthy();
  });

  it('keeps a document when the person says no to removing it', async () => {
    const backend = new Backend(EMPLOYER_FIELDS);
    renderDom(<Harness backend={backend} type={EMPLOYER} />);
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0'));
    await addEmployer('Test Employer A', '100');
    await waitFor(() => screen.getByTestId('tile-sb_45_1:0-remove'));
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0-remove'));
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0-remove-no'));
    expect(screen.queryByTestId('tile-sb_45_1:0-remove-ask')).toBeNull();
    expect(backend.deleted).toEqual([]);
    expect(screen.getByTestId('tile-sb_45_1:0-remove')).toBeTruthy();
  });

  it('shows the error under the tile when removing fails, and keeps the question open', async () => {
    const backend = new Backend(EMPLOYER_FIELDS);
    renderDom(<Harness backend={backend} type={EMPLOYER} />);
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0'));
    await addEmployer('Test Employer A', '100');
    await waitFor(() => screen.getByTestId('tile-sb_45_1:0-remove'));
    backend.api.deleteDocument = vi.fn().mockRejectedValue(new Error('network'));
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0-remove'));
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0-remove-yes'));
    await waitFor(() => expect(screen.getByTestId('tile-sb_45_1:0-remove-error')).toBeTruthy());
    expect(screen.getByTestId('tile-sb_45_1:0-remove-ask')).toBeTruthy();
  });

  it('edits a typed employer with its stored values and keeps its place', async () => {
    const backend = new Backend(EMPLOYER_FIELDS);
    renderDom(<Harness backend={backend} type={EMPLOYER} />);
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0'));
    await addEmployer('Test Employer A', '12000');
    await waitFor(() => screen.getByTestId('tile-sb_45_1:0-edit'));
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0-edit'));
    await waitFor(() =>
      expect((screen.getByTestId('manual-employer_name') as HTMLInputElement).value).toBe(
        'Test Employer A',
      ),
    );
    expect((screen.getByTestId('manual-taxable_income') as HTMLInputElement).value).toContain('12');
    type('manual-employer_name', 'Test Employer A2');
    fireEvent.click(screen.getByTestId('manual-save'));
    await waitFor(() => expect(labelOf('tile-sb_45_1:0')).toContain('Test Employer A2'));
    expect(backend.docs).toHaveLength(1);
    expect(backend.submitted[1]!.documentId).toBe(backend.submitted[0]!.documentId);
  });

  it('does not save a typed employer without its required income', async () => {
    const backend = new Backend(EMPLOYER_FIELDS);
    renderDom(<Harness backend={backend} type={EMPLOYER} />);
    fireEvent.click(screen.getByTestId('tile-sb_45_1:0'));
    await screen.findByTestId('manual-employer_name');
    type('manual-employer_name', 'Test Employer A');
    fireEvent.click(screen.getByTestId('manual-save'));
    expect(backend.submitted).toEqual([]);
    expect(screen.getByTestId('field-error').textContent).not.toBe('');
  });
});

describe('J08: several donations of two classes', () => {
  it('sends one document per donation, each with its recipient class and amount', async () => {
    const backend = new Backend(DONATION_FIELDS);
    renderDom(<Harness backend={backend} type={DONATION} />);

    fireEvent.click(screen.getByTestId('tile-donation:0'));
    await screen.findByTestId('manual-recipient_class');
    // no class picked: not sent, the choice shows its error
    type('manual-amount', '200');
    fireEvent.click(screen.getByTestId('manual-save'));
    expect(backend.submitted).toEqual([]);
    expect(screen.getByTestId('manual-recipient_class').textContent).toContain('Напиши отговор');

    fireEvent.click(screen.getByTestId('manual-recipient_class-low'));
    fireEvent.click(screen.getByTestId('manual-save'));
    await waitFor(() => expect(backend.submitted).toHaveLength(1));

    await waitFor(() => screen.getByTestId('add-another-donation'));
    fireEvent.click(screen.getByTestId('add-another-donation'));
    await screen.findByTestId('manual-recipient_class');
    type('manual-recipient_name', 'Test Charity');
    fireEvent.click(screen.getByTestId('manual-recipient_class-high'));
    type('manual-amount', '2500.50');
    fireEvent.click(screen.getByTestId('manual-save'));
    await waitFor(() => expect(backend.submitted).toHaveLength(2));

    expect(backend.submitted.map((s) => [s.docType, s.fields])).toEqual([
      ['donation', { recipient_class: 'low', amount: '200.00' }],
      ['donation', { recipient_name: 'Test Charity', recipient_class: 'high', amount: '2500.50' }],
    ]);
    // the engine adds them up per class; the app only shows the two entries by name
    await waitFor(() => expect(labelOf('tile-donation:1')).toContain('Дарение 2: Test Charity'));
  });
});

const doc = (over: Partial<DocItem>): DocItem => ({
  documentId: 'd1',
  status: 'done',
  docType: 'sb_45_1',
  ...over,
});

describe('J08: pure rules', () => {
  it('names a tile by its label, with its number when the type has several slots', () => {
    expect(tileDisplayTitle('Работодател', { label: 'Acme' })).toBe('Работодател: Acme');
    expect(tileDisplayTitle('Работодател', { label: 'Acme', slot: { index: 2, of: 3 } })).toBe(
      'Работодател 2: Acme',
    );
    expect(tileDisplayTitle('Работодател', { slot: { index: 2, of: 3 } })).toBe(
      'Работодател (2/3)',
    );
    expect(tileDisplayTitle('Работодател', {})).toBe('Работодател');
  });

  it('offers "add another" only for a repeatable type with no empty slot', () => {
    const none = buildTiles([EMPLOYER], []);
    expect(addAnotherTypes([EMPLOYER], none)).toEqual([]);
    const one = buildTiles([EMPLOYER], [doc({ typed: true })]);
    expect(addAnotherTypes([EMPLOYER], one)).toEqual([EMPLOYER]);
    const threeSlots = buildTiles([{ ...EMPLOYER, count: 3 }], [doc({ typed: true })]);
    expect(addAnotherTypes([{ ...EMPLOYER, count: 3 }], threeSlots)).toEqual([]);
    const fixed = buildTiles([{ ...EMPLOYER, repeatable: false }], [doc({ typed: true })]);
    expect(addAnotherTypes([{ ...EMPLOYER, repeatable: false }], fixed)).toEqual([]);
  });

  it('gives Edit only to typed documents and Remove to every settled one', () => {
    const tiles = buildTiles(
      [EMPLOYER],
      [
        doc({ documentId: 'a', typed: true, createdAt: '1' }),
        doc({ documentId: 'b', confirmed: true, createdAt: '2' }),
        doc({ documentId: 'c', status: 'reading', createdAt: '3' }),
      ],
    );
    expect(tiles.map((t) => tileMore(t))).toEqual([['edit', 'remove'], ['remove'], []]);
    expect(tileMore({ doc: doc({ typed: true }), state: 'manual' })).toEqual([]);
  });

  it('a choice field must be one of its options, and a required field may not be left empty', () => {
    const fields: ProposalField[] = DONATION_FIELDS.fields.map((f) => ({
      ...f,
      value: null,
      confidence: 0,
    }));
    expect(buildManualPayload('donation', fields, { amount: '5' })).toEqual({
      errors: { recipient_class: 'required' },
    });
    expect(
      buildManualPayload('donation', fields, { recipient_class: 'huge', amount: '5' }),
    ).toEqual({ errors: { recipient_class: 'not_an_option' } });
    expect(buildManualPayload('donation', fields, { recipient_class: 'mid', amount: '5' })).toEqual(
      { ok: { docType: 'donation', fields: { recipient_class: 'mid', amount: '5.00' } } },
    );
  });

  it('writes stored values back as the person typed them, a number as text', () => {
    const fields: ProposalField[] = DONATION_FIELDS.fields.map((f) => ({
      ...f,
      value: null,
      confidence: 0,
    }));
    const inputs = inputsFromValues(
      fields,
      { recipient_class: 'high', amount: '2500.50', recipient_name: null },
      'en',
    );
    expect(inputs.recipient_class).toBe('high');
    expect(inputs.amount).toContain('2,500.50');
    expect(inputs.recipient_name).toBe('');
  });
});
