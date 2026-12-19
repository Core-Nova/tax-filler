// @vitest-environment jsdom
import type { StatementMatch } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { FileRowTools } from '../src/features/firm/components/FileRowTools';
import { StatementMatchesView } from '../src/features/firm/components/StatementMatchesView';
import { StatementMatchingSetting } from '../src/features/firm/components/StatementMatchingSetting';
import { confirmTarget, matchNotice } from '../src/features/firm/model/statementMatching';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { fakeApi, record, renderFirm } from './firmFixtures';

const DOC = '00000000-0000-4000-8000-0000000000d1';
const INV1 = '00000000-0000-4000-8000-0000000000a1';
const INV2 = '00000000-0000-4000-8000-0000000000a2';
const OWN = '00000000-0000-4000-8000-0000000000c1';
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';

beforeEach(() => {
  setFlagOverride('billing.statement_matching', true);
  setFlagOverride('firm.bank_import', true);
});
afterEach(() => {
  setFlagOverride('billing.statement_matching', undefined);
  setFlagOverride('firm.bank_import', undefined);
});

const match = (id: string, over: Partial<StatementMatch> = {}): StatementMatch => ({
  id,
  documentId: DOC,
  statement: 1,
  entry: 1,
  amount: { amount: '120.00', currency: 'EUR' },
  bookedOn: '2026-11-05',
  status: 'proposed',
  basis: 'number',
  invoiceId: INV1,
  candidates: [INV1],
  createdAt: '2026-12-01T10:00:00Z',
  ...over,
});
const M1 = '00000000-0000-4000-8000-0000000000b1';
const M2 = '00000000-0000-4000-8000-0000000000b2';
const imports = (status: 'pending' | 'proposed') => ({
  items: [
    {
      documentId: DOC,
      clientId: OWN,
      format: 'camt.053' as const,
      transactionCount: 4,
      status,
      receivedAt: '2026-12-01T10:00:00Z',
    },
  ],
});
const invoice = (id: string, number: string) =>
  record({
    id,
    type: 'invoice',
    data: { number, clientId: OWN, total: { amount: '120.00', currency: 'EUR' }, lines: [{}] },
    status: { key: 'issued', label: 'Issued', tone: 'info' },
  });

function api(over: Partial<FirmApi> = {}) {
  return fakeApi({
    statementImports: vi.fn(async () => imports('proposed')),
    statementMatches: vi.fn(async () => ({
      items: [
        match(M1),
        match(M2, { entry: 2, status: 'ambiguous', invoiceId: null, candidates: [INV1, INV2] }),
      ],
    })),
    list: vi.fn(async () => ({
      items: [invoice(INV1, '0000123'), invoice(INV2, '0000124')],
      counts: {},
    })) as never,
    ...over,
  });
}

describe('statement match model (AF41d)', () => {
  it('confirms a proposed match as it is and an unclear one only with a chosen candidate', () => {
    expect(confirmTarget({ status: 'proposed' }, undefined)).toEqual({ ok: true });
    expect(confirmTarget({ status: 'ambiguous' }, undefined)).toEqual({ ok: false });
    expect(confirmTarget({ status: 'ambiguous' }, INV2)).toEqual({ ok: true, invoiceId: INV2 });
    expect(confirmTarget({ status: 'confirmed' }, undefined)).toEqual({ ok: false });
  });

  it('turns the service refusals into lines', () => {
    expect(matchNotice({ status: 404 }).key).toBe('firm.match.off');
    expect(matchNotice({ status: 503, code: 'document_unavailable' }).key).toBe(
      'firm.match.documentUnavailable',
    );
    expect(matchNotice({ status: 409 })).toEqual({ key: 'firm.match.conflict', reload: true });
    expect(matchNotice({ status: 422, code: 'overpayment' }).key).toBe('firm.match.overpayment');
    expect(matchNotice({ status: 400 }).key).toBe('firm.match.chooseInvoice');
    expect(matchNotice({ status: 500 }).key).toBe('firm.guard.failed');
  });
});

describe('Bank matches view (AF41d)', () => {
  it('lists the lines with amount, date and the invoice or the candidates', async () => {
    renderFirm(<StatementMatchesView />, api());
    await waitFor(() => dom.getByTestId(`match-${M1}`));
    expect(text(`match-${M1}-amount`)).toContain('120');
    expect(text(`match-${M1}-invoice`)).toContain('0000123');
    expect(dom.getByTestId(`match-${M2}-candidate-${INV2}`).textContent).toContain('0000124');
    expect(dom.queryByTestId(`match-${M2}-invoice`)).toBeNull();
  });

  it('confirms a proposed match without a body and needs a choice for an unclear one', async () => {
    const confirmStatementMatch = vi.fn(async (id: string) => match(id, { status: 'confirmed' }));
    renderFirm(<StatementMatchesView />, api({ confirmStatementMatch }));
    await waitFor(() => dom.getByTestId(`match-${M1}`));
    expect(
      (dom.getByTestId(`match-confirm-${M2}`) as HTMLButtonElement).getAttribute('aria-disabled'),
    ).toBe('true');
    click(`match-confirm-${M1}`);
    await waitFor(() => expect(confirmStatementMatch).toHaveBeenCalledWith(M1, undefined));
    await waitFor(() => dom.getByTestId(`match-${M2}-candidate-${INV2}`));
    click(`match-${M2}-candidate-${INV2}`);
    click(`match-confirm-${M2}`);
    await waitFor(() => expect(confirmStatementMatch).toHaveBeenCalledWith(M2, INV2));
  });

  it('rejects only after the question is confirmed', async () => {
    const rejectStatementMatch = vi.fn(async (id: string) => match(id, { status: 'rejected' }));
    renderFirm(<StatementMatchesView />, api({ rejectStatementMatch }));
    await waitFor(() => dom.getByTestId(`match-${M1}`));
    click(`match-reject-${M1}`);
    expect(rejectStatementMatch).not.toHaveBeenCalled();
    click(`confirm-match-reject-${M1}-yes`);
    await waitFor(() => expect(rejectStatementMatch).toHaveBeenCalledWith(M1));
  });

  it('shows the refusal of a confirm as text', async () => {
    const confirmStatementMatch = vi.fn(() =>
      Promise.reject(Object.assign(new Error('x'), { status: 422, code: 'overpayment' })),
    );
    renderFirm(<StatementMatchesView />, api({ confirmStatementMatch }));
    await waitFor(() => dom.getByTestId(`match-${M1}`));
    click(`match-confirm-${M1}`);
    await waitFor(() => dom.getByTestId('match-notice'));
  });

  it('asks for proposals of a statement that has none yet', async () => {
    const statementImports = vi
      .fn()
      .mockResolvedValueOnce(imports('pending'))
      .mockResolvedValue(imports('proposed'));
    const proposeStatementMatches = vi.fn(async () => ({ items: [match(M1)] }));
    renderFirm(<StatementMatchesView />, api({ statementImports, proposeStatementMatches }));
    await waitFor(() => dom.getByTestId('match-find'));
    click('match-find');
    await waitFor(() => expect(proposeStatementMatches).toHaveBeenCalledWith(DOC));
    await waitFor(() => dom.getByTestId(`match-${M1}`));
  });

  it('says so when there is no statement', async () => {
    renderFirm(
      <StatementMatchesView />,
      api({ statementImports: vi.fn(async () => ({ items: [] })) }),
    );
    await waitFor(() => dom.getByTestId('match-no-statements'));
  });

  it('shows only a line while the flag is off', () => {
    setFlagOverride('billing.statement_matching', false);
    renderFirm(<StatementMatchesView />, api());
    expect(dom.queryByTestId('bank-matches')).toBeNull();
  });
});

const file = (kind: string) =>
  record({ id: DOC, type: 'file', data: { name: 'nov.xml', kind, year: 2026 } });

describe('Find matches on a statement file and the own client setting (AF41d)', () => {
  const ctx = { busy: false, calls: { run: vi.fn() }, writes: {} } as never;

  it('shows next to the Statement chip of a bank statement only, and reports the count', async () => {
    const proposeStatementMatches = vi.fn(async () => ({ items: [match(M1), match(M2)] }));
    renderFirm(
      <FileRowTools record={file('bank_statements')} ctx={ctx} bin={false} />,
      api({ proposeStatementMatches }),
    );
    click(`file-find-matches-${DOC}`);
    await waitFor(() => expect(text(`file-find-matches-${DOC}-result`)).toContain('2'));
    expect(proposeStatementMatches).toHaveBeenCalledWith(DOC);
  });

  it('is not offered for another kind of file or with the flag off', () => {
    renderFirm(<FileRowTools record={file('invoices')} ctx={ctx} bin={false} />, api());
    expect(dom.queryByTestId(`file-find-matches-${DOC}`)).toBeNull();
  });

  it('names the own client group, or none', async () => {
    const setStatementMatchingSettings = vi.fn(async (id: string | null) => ({ ownClientId: id }));
    const list = vi.fn(async (type: string) => ({
      items:
        type === 'clients'
          ? [record({ id: OWN, type: 'client', data: { name: 'Example Ltd' } })]
          : [],
      counts: {},
    })) as never;
    renderFirm(
      <StatementMatchingSetting />,
      api({
        statementMatchingSettings: vi.fn(async () => ({ ownClientId: null })),
        setStatementMatchingSettings,
        list,
      }),
    );
    await waitFor(() => dom.getByTestId('match-own-client-none'));
    await waitFor(() => dom.getByTestId(`match-own-client-${OWN}`));
    click(`match-own-client-${OWN}`);
    await waitFor(() => expect(setStatementMatchingSettings).toHaveBeenCalledWith(OWN));
    click('match-own-client-none');
    await waitFor(() => expect(setStatementMatchingSettings).toHaveBeenCalledWith(null));
  });

  it('shows the refusal of a member who may not manage', async () => {
    renderFirm(
      <StatementMatchingSetting />,
      api({
        statementMatchingSettings: vi.fn(async () => ({ ownClientId: null })),
        setStatementMatchingSettings: vi.fn(() =>
          Promise.reject(Object.assign(new Error('x'), { status: 403 })),
        ),
        list: vi.fn(async () => ({ items: [], counts: {} })) as never,
      }),
    );
    await waitFor(() => dom.getByTestId('match-own-client-none'));
    click('match-own-client-none');
    await waitFor(() => dom.getByTestId('match-setting-notice'));
  });
});
