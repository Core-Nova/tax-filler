// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { EntityRetentionSection } from '../src/features/firm/components/EntityRetentionSection';
import {
  type ClientRetention,
  type EntityErasurePlan,
  bodyOf,
  formOf,
  mayErase,
  retentionProblem,
  settingLine,
  sizeOf,
} from '../src/features/firm/model/entityRetention';
import { fakeApi, renderFirm } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useFocusEffect: () => undefined,
}));

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const ENTITY = '00000000-0000-4000-8000-0000000000e1';
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const copy = (key: string, values?: Record<string, string>) =>
  `${key}${values ? JSON.stringify(values) : ''}`;

const setting = {
  clientId: CLIENT,
  entityId: ENTITY,
  closedOn: '2025-06-30',
  keepYears: 5,
  legalHold: false,
  version: 2,
};

function retention(over: Partial<ClientRetention['entities'][number]> = {}): ClientRetention {
  return {
    clientId: CLIENT,
    entities: [{ entityId: ENTITY, name: 'Example Ltd', status: 'closed', setting: null, ...over }],
    partial: [],
  };
}

function plan(over: Partial<EntityErasurePlan> = {}): EntityErasurePlan {
  return {
    clientId: CLIENT,
    entityId: ENTITY,
    today: '2031-06-01',
    blockers: [],
    openFiles: 0,
    due: { files: 2, versions: 1, statements: 0, bytes: 2048 },
    kept: { files: 1, until: '2076-12-31' },
    items: [
      {
        id: 'f1',
        name: 'contract.pdf',
        kind: 'contracts',
        year: 2019,
        status: 'booked',
        binned: false,
        keepUntil: '2030-12-31',
        rule: 'kind',
      },
    ],
    truncated: false,
    openWork: [],
    partial: [],
    ...over,
  };
}

describe('entity retention model (AF28)', () => {
  it('says how an entity is kept', () => {
    expect(settingLine(null).key).toBe('firm.ret.byKind');
    expect(settingLine(setting)).toEqual({
      key: 'firm.ret.afterClosure',
      values: { years: '5', date: '2025-06-30' },
    });
    expect(settingLine({ ...setting, closedOn: null }).key).toBe('firm.ret.afterYear');
  });

  it('checks the form before anything is sent', () => {
    expect(formOf(setting)).toEqual({ closedOn: '2025-06-30', keepYears: '5', legalHold: false });
    expect(bodyOf({ closedOn: '', keepYears: '', legalHold: true })).toEqual({
      body: { closedOn: null, keepYears: null, legalHold: true },
    });
    expect(bodyOf({ closedOn: '30.06.2025', keepYears: '5', legalHold: false })).toEqual({
      error: 'firm.ret.badDate',
    });
    expect(bodyOf({ closedOn: '', keepYears: '101', legalHold: false })).toEqual({
      error: 'firm.ret.badYears',
    });
  });

  it('offers the deletion only when something is due and nothing blocks it', () => {
    expect(mayErase(plan())).toBe(true);
    expect(mayErase(plan({ blockers: ['open_work'] }))).toBe(false);
    expect(mayErase(plan({ partial: ['work'] }))).toBe(false);
    expect(mayErase(plan({ due: { files: 0, versions: 0, statements: 0, bytes: 0 } }))).toBe(false);
    expect(retentionProblem(new ApiError(409, 'legal_hold'))).toBe('firm.ret.blocker.legal_hold');
    expect(retentionProblem(new ApiError(409, 'record_changed'))).toBe('firm.ret.changed');
    expect(retentionProblem(new ApiError(403, 'partner_only'))).toBe('firm.off.partnerOnly');
    expect(sizeOf(2048)).toBe('2.0 KB');
  });
});

describe('retention and deletion per entity (AF28)', () => {
  it('sets an entity period with its version', async () => {
    const clientRetention = vi
      .fn()
      .mockResolvedValueOnce(retention())
      .mockResolvedValue(retention({ setting }));
    const setEntityRetention = vi.fn(async () => setting);
    renderFirm(
      <EntityRetentionSection clientId={CLIENT} copyOf={copy} />,
      fakeApi({ clientRetention, setEntityRetention } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId(`ret-entity-${ENTITY}`));
    expect(text(`ret-line-${ENTITY}`)).toBe('firm.ret.byKind');
    click(`ret-edit-${ENTITY}`);
    fireEvent.change(dom.getByTestId(`ret-closed-${ENTITY}`), {
      target: { value: '2025-06-30' },
    });
    fireEvent.change(dom.getByTestId(`ret-years-${ENTITY}`), { target: { value: '5' } });
    click(`ret-save-${ENTITY}`);
    await waitFor(() =>
      expect(setEntityRetention).toHaveBeenCalledWith(
        CLIENT,
        ENTITY,
        { closedOn: '2025-06-30', keepYears: 5, legalHold: false },
        undefined,
      ),
    );
    await waitFor(() => expect(text(`ret-line-${ENTITY}`)).toContain('firm.ret.afterClosure'));
  });

  it('shows the dry run and deletes only after the second press', async () => {
    const eraseEntity = vi.fn(async () => ({
      id: 'r1',
      clientId: CLIENT,
      entityId: ENTITY,
      actorId: 'p1',
      at: '2031-06-01T09:00:00.000Z',
      files: 2,
      versions: 1,
      statements: 0,
      bytes: 2048,
      kept: 1,
      failed: 0,
    }));
    const entityErasurePlan = vi
      .fn()
      .mockResolvedValueOnce(plan())
      .mockResolvedValue(plan({ due: { files: 0, versions: 0, statements: 0, bytes: 0 } }));
    renderFirm(
      <EntityRetentionSection clientId={CLIENT} copyOf={copy} />,
      fakeApi({
        clientRetention: vi.fn(async () => retention()),
        entityErasurePlan,
        eraseEntity,
      } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId(`ret-dry-${ENTITY}`));
    click(`ret-dry-${ENTITY}`);
    await waitFor(() => dom.getByTestId(`ret-plan-${ENTITY}`));
    expect(text(`ret-due-${ENTITY}`)).toContain('"n":"2"');
    expect(dom.getByText('contract.pdf · 2019 · contracts')).toBeTruthy();
    click(`ret-erase-${ENTITY}`);
    expect(eraseEntity).not.toHaveBeenCalled();
    click(`ret-erase-${ENTITY}`);
    await waitFor(() => expect(eraseEntity).toHaveBeenCalledWith(CLIENT, ENTITY));
    await waitFor(() => expect(text(`ret-done-${ENTITY}`)).toContain('2031-06-01'));
    expect(dom.queryByTestId(`ret-erase-${ENTITY}`)).toBeNull();
  });

  it('names what blocks the deletion and offers no button', async () => {
    renderFirm(
      <EntityRetentionSection clientId={CLIENT} copyOf={copy} />,
      fakeApi({
        clientRetention: vi.fn(async () => retention({ setting: { ...setting, legalHold: true } })),
        entityErasurePlan: vi.fn(async () => plan({ blockers: ['legal_hold', 'open_work'] })),
      } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId(`ret-dry-${ENTITY}`));
    expect(text(`ret-line-${ENTITY}`)).toContain('firm.ret.held');
    click(`ret-dry-${ENTITY}`);
    await waitFor(() => dom.getByTestId('ret-blocker-legal_hold'));
    expect(dom.getByTestId('ret-blocker-open_work')).toBeTruthy();
    expect(dom.queryByTestId(`ret-erase-${ENTITY}`)).toBeNull();
  });

  it('is hidden while the flag is off or for a member who is not a partner', async () => {
    const clientRetention = vi.fn(async () => {
      throw new ApiError(404, 'not_found');
    });
    renderFirm(
      <EntityRetentionSection clientId={CLIENT} copyOf={copy} />,
      fakeApi({ clientRetention } as Partial<FirmApi>),
    );
    await waitFor(() => expect(clientRetention).toHaveBeenCalled());
    expect(dom.queryByTestId('off-retention')).toBeNull();
  });
});
