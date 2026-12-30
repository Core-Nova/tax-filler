// @vitest-environment jsdom
import type { RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { AmlScreen } from '../src/features/firm/components/AmlScreen';
import { amlRow } from '../src/features/firm/model/aml';
import { keepingOf, longerBody, yearBody } from '../src/features/firm/model/amlKeeping';
import { firmRecordsMessages } from '../src/i18n/firmRecordsMessages';
import { MEMBER, fakeApi, me, record, renderFirm } from './firmFixtures';

// one router for every render: a new object each time would make the screen render for ever
const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const open = vi.fn();
const click = (id: string) => {
  fireEvent.click(dom.getByTestId(id));
};
const text = (id: string) => dom.getByTestId(id).textContent;
const type = (id: string, value: string) => {
  fireEvent.change(dom.getByTestId(id), { target: { value } });
};
const ok = <T,>(value: T) => vi.fn((..._args: unknown[]) => Promise.resolve(value));
const status = (key: string) => ({ key, label: key, tone: 'info' as const });
const client = record({ id: 'c1', data: { name: 'Client One' }, status: status('client') });

/** A fake API whose lists are the client and [files]. */
function withFiles(files: RecordEnvelope[], over: Partial<FirmApi> = {}) {
  const byType: Record<string, RecordEnvelope[]> = { clients: [client], 'aml-files': files };
  const list = vi.fn((kind: string) =>
    Promise.resolve({ items: byType[kind] ?? [], nextCursor: null }),
  );
  return fakeApi({ list: list as unknown as FirmApi['list'], ...over });
}

/** The write has ended and its buttons work again. */
const idle = (id: string) =>
  waitFor(() => {
    expect(dom.getByTestId(id).getAttribute('aria-disabled')).not.toBe('true');
  });

describe('The model of how long an AML file is kept', () => {
  it('an owner that was superseded no longer counts', () => {
    const owners = [
      { id: 'o1', name: 'A', sharePercent: '51.00', supersededAt: '2026-12-01T10:00:00Z' },
      { id: 'o2', name: 'B', sharePercent: '30.50' },
    ];
    const row = amlRow(record({ data: { owners }, status: status('rereview') }));
    expect(row.owners.map((o) => o.id)).toEqual(['o2']);
    expect(row.shareTotal).toBe('30.50');
  });

  it('a file is only kept longer: a valid later day, or a four-digit year', () => {
    expect(longerBody('soon', '2031-06-30')).toEqual({ error: 'firm.aml.keep.dayInvalid' });
    expect(longerBody('2031-06-30', '2031-06-30')).toEqual({ error: 'firm.aml.keep.dayEarlier' });
    expect(longerBody(' 2032-06-30 ', '2031-06-30')).toEqual({
      body: { reason: 'longer_term', keepUntil: '2032-06-30' },
    });
    expect(yearBody('27')).toEqual({ error: 'firm.aml.keep.yearInvalid' });
    expect(yearBody('2027')).toEqual({
      body: { reason: 'calendar_year', countFrom: '2027-01-01' },
    });
    expect(keepingOf(record({ data: {}, status: status('approved') }))).toEqual({
      keepUntil: undefined,
      baseUntil: undefined,
      hold: undefined,
    });
  });

  it('the words for keeping and holding a file say nothing of the authorities', () => {
    const telling =
      /disclos|report|authorit|suspic|investigat|агенция|разузнаване|разкри|съмнен|уведом|орган/i;
    for (const words of [firmRecordsMessages.bg, firmRecordsMessages.en]) {
      const lines = Object.entries(words).filter(([key]) => /^firm\.aml\.(keep|hold)\./.test(key));
      expect(lines.length).toBeGreaterThan(10);
      expect(lines.filter(([, line]) => telling.test(line))).toEqual([]);
    }
  });
});

describe('How long an AML file is kept, and its earlier reviews', () => {
  const kept = record({
    id: 'a3',
    data: { clientId: 'c1', rating: 'low', keepUntil: '2031-06-30' },
    status: status('approved'),
  });
  const held = record({
    id: 'a4',
    data: {
      clientId: 'c1',
      hold: { reason: 'firm_decision', placedAt: '2026-12-01T10:00:00Z', placedBy: MEMBER },
    },
    status: status('approved'),
  });
  const partner = me({ roles: ['partner'], permissions: ['firm.read', 'aml.read', 'aml.approve'] });

  it('a partner keeps an approved file longer, and an earlier day never leaves the screen', async () => {
    const lengthenAmlRetention = ok(kept);
    renderFirm(<AmlScreen onOpen={open} />, withFiles([kept], { lengthenAmlRetention }), partner);
    await waitFor(() => dom.getByTestId('aml-parts-a3'));
    expect(text('aml-a3')).toContain('Пази се до 2031-06-30');
    click('aml-parts-a3');
    await waitFor(() => dom.getByTestId('keeping-a3'));
    type('keep-day-a3', '2030-01-01');
    click('keep-day-save-a3');
    expect(text('keeping-a3')).toContain('след сегашния край');
    expect(lengthenAmlRetention).not.toHaveBeenCalled();
    type('keep-day-a3', '2032-06-30');
    click('keep-day-save-a3');
    await waitFor(() => {
      expect(lengthenAmlRetention).toHaveBeenCalledWith('a3', 3, {
        reason: 'longer_term',
        keepUntil: '2032-06-30',
      });
    });
    await idle('keep-year-save-a3');
    type('keep-year-a3', '2027');
    click('keep-year-save-a3');
    await waitFor(() => {
      expect(lengthenAmlRetention).toHaveBeenLastCalledWith('a3', 3, {
        reason: 'calendar_year',
        countFrom: '2027-01-01',
      });
    });
  });

  it('a partner holds a file, and a held one says so and is released after a question', async () => {
    const holdAmlFile = ok(kept);
    const liftAmlHold = ok(held);
    renderFirm(
      <AmlScreen onOpen={open} />,
      withFiles([kept, held], { holdAmlFile, liftAmlHold }),
      partner,
    );
    await waitFor(() => dom.getByTestId('aml-parts-a3'));
    expect(text('aml-a4')).toContain('Задържано');
    click('aml-parts-a3');
    click('aml-parts-a4');
    await waitFor(() => dom.getByTestId('hold-firm_decision-a3'));
    click('hold-firm_decision-a3');
    await waitFor(() => {
      expect(holdAmlFile).toHaveBeenCalledWith('a3', 3, 'firm_decision');
    });
    await idle('hold-lift-a4');
    click('hold-lift-a4');
    expect(liftAmlHold).not.toHaveBeenCalled();
    click('confirm-hold-lift-a4-yes');
    await waitFor(() => {
      expect(liftAmlHold).toHaveBeenCalledWith('a4', 3);
    });
  });

  it('an accountant sees the earlier reviews but no control over how long the file is kept', async () => {
    const amlRounds = ok({
      items: [
        {
          round: 1,
          closedAt: '2026-12-01T10:00:00Z',
          closedBy: 'system',
          data: {
            rating: 'low' as const,
            answers: {
              country: 'BG',
              cash: 'no' as const,
              pep: 'no' as const,
              owners: 'simple' as const,
            },
            checks: [
              {
                key: 'ubo' as const,
                done: true,
                doneAt: '2025-12-01T10:00:00Z',
                doneBy: MEMBER,
              },
            ],
            owners: [{ id: 'o1', name: 'Owner One', sharePercent: '60.00' }],
            approvedBy: MEMBER,
            approvedAt: '2025-12-02T10:00:00Z',
          },
        },
      ],
    });
    renderFirm(<AmlScreen onOpen={open} />, withFiles([kept], { amlRounds }));
    await waitFor(() => dom.getByTestId('aml-parts-a3'));
    click('aml-parts-a3');
    expect(dom.queryByTestId('keeping-a3')).toBeNull();
    expect(amlRounds).not.toHaveBeenCalled();
    click('rounds-open-a3');
    await waitFor(() => dom.getByTestId('round-a3-1'));
    expect(text('round-a3-1')).toContain('Нисък риск');
    expect(text('round-a3-1')).toContain('Owner One');
    expect(text('round-a3-1')).toContain('Собственици');
  });
});
