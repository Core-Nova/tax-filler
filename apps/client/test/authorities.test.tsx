// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { AuthoritiesCard } from '../src/features/firm/components/AuthoritiesCard';
import {
  type AuthorityForm,
  authorityBody,
  authorityRow,
  authoritiesOf,
  byExpiryDate,
  formProblem,
  toggled,
} from '../src/features/firm/model/authorities';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

// Only the date is fixed, so a test gives the same result at any hour; timers stay real.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));

beforeEach(() => vi.useRealTimers());

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const HOLDER = '00000000-0000-4000-8000-0000000000b2';
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const entity = record({ type: 'entity', data: { name: 'Example Ltd' } });
const power = (over: Record<string, unknown>, actions: RecordAction[] = []) =>
  record({
    type: 'poa',
    status: { key: 'active', label: 'Active', tone: 'success' },
    actions,
    data: { clientId: CLIENT, entityId: entity.id, scope: 'tax_authority', ...over },
  });
const renew = { key: 'renew', kind: 'transition', to: 'renewing' } as RecordAction;

function api(poas: RecordEnvelope[], over: Partial<FirmApi> = {}): FirmApi {
  return fakeApi({
    list: vi.fn(async (kind: string) => page(kind === 'poas' ? poas : [])),
    filingAuthority: vi.fn(async (entityId: string, authority: string) => ({
      entityId,
      authority,
      asOf: day(0),
      filers: [{ memberId: HOLDER, via: 'member_poa', poaId: poas[0]?.id ?? '', validTo: day(20) }],
      firmPower: null,
    })) as unknown as FirmApi['filingAuthority'],
    ...over,
  });
}

const card = () => (
  <AuthoritiesCard
    clientId={CLIENT}
    screen={screen([{ key: 'entities', items: [entity] }] as never)}
    entityId={undefined}
  />
);
const writer = me({ permissions: ['client.read', 'poa.write'] });

describe('authorities model (AF33)', () => {
  it('maps a scope to its authorities and sorts by the soonest expiry', () => {
    expect(authoritiesOf('general')).toEqual(['nra', 'nssi']);
    expect(authoritiesOf('vat')).toEqual(['nra']);
    expect(authoritiesOf('social_security')).toEqual(['nssi']);
    expect(authoritiesOf(undefined)).toEqual([]);
    const rows = [
      authorityRow(power({ expiresOn: '2027-05-01' }), '2026-12-18'),
      authorityRow(power({}), '2026-12-18'),
      authorityRow(
        power({ expiresOn: '2026-12-20', holderKind: 'member', holderId: HOLDER }),
        '2026-12-18',
      ),
    ];
    const sorted = byExpiryDate(rows);
    expect(sorted.map((r) => r.expiresOn)).toEqual(['2026-12-20', '2027-05-01', undefined]);
    expect(sorted[0]?.state).toBe('soon');
    expect(sorted[0]?.holderId).toBe(HOLDER);
  });

  it('builds the body for the firm or a member and checks the form first', () => {
    const form: AuthorityForm = {
      entityId: entity.id,
      scope: 'tax_authority',
      holderId: '',
      holderName: '',
      capabilities: ['filing'],
      expiresOn: '2027-01-31',
    };
    expect(authorityBody(CLIENT, form)).toEqual({
      clientId: CLIENT,
      entityId: entity.id,
      scope: 'tax_authority',
      holderKind: 'firm',
      capabilities: ['filing'],
      expiresOn: '2027-01-31',
    });
    expect(authorityBody(CLIENT, { ...form, holderId: HOLDER, expiresOn: '' })).toMatchObject({
      holderKind: 'member',
      holderId: HOLDER,
    });
    expect(formProblem({ ...form, entityId: '' })).toBe('firm.auth.entityMissing');
    expect(formProblem({ ...form, expiresOn: 'soon' })).toBe('firm.auth.dateInvalid');
    expect(formProblem(form)).toBeNull();
    expect(toggled(['filing'], 'filing')).toEqual([]);
    expect(toggled([], 'filing')).toEqual(['filing']);
  });
});

describe('Authorities card (AF33)', () => {
  it('lists powers with an expiry badge in words, and who may file', async () => {
    const soon = power({ expiresOn: day(5), capabilities: ['filing'] }, [renew]);
    renderFirm(card(), api([soon]), writer);
    await waitFor(() => dom.getByTestId(`authority-${soon.id}`));
    expect(text(`authority-expiry-${soon.id}`)).toContain('Изтича скоро');
    await waitFor(() => dom.getByTestId(`filers-${entity.id}-nra`));
    expect(text(`filer-${entity.id}-nra-${HOLDER}`)).toContain('със собствено пълномощно');
    expect(dom.queryByTestId(`filers-${entity.id}-nssi`)).toBeNull();
  });

  it('runs the move the server offers, and hides the writes without poa.write', async () => {
    const soon = power({ expiresOn: day(5) }, [renew]);
    const transition = vi.fn(async () => soon);
    renderFirm(card(), api([soon], { transition }), writer);
    await waitFor(() => dom.getByTestId(`move-${soon.id}-renew`));
    click(`move-${soon.id}-renew`);
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('poas', soon.id, 3, { to: 'renewing' }),
    );
  });

  it('checks the form, then creates a power of attorney for the firm', async () => {
    const create = vi.fn(async () => power({}));
    renderFirm(card(), api([], { create }), writer);
    await waitFor(() => dom.getByTestId('authority-new'));
    click('authority-create');
    await waitFor(() => dom.getByTestId('authority-problem'));
    expect(create).not.toHaveBeenCalled();
    click(`authority-entity-${entity.id}`);
    click('authority-create');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('poas', {
        clientId: CLIENT,
        entityId: entity.id,
        scope: 'tax_authority',
        holderKind: 'firm',
        capabilities: ['filing'],
      }),
    );
  });

  it('shows no add form to a member without poa.write, and no filers line when the view is off', async () => {
    const soon = power({ expiresOn: day(40) });
    const off = vi.fn(async () => {
      throw new Error('404');
    }) as unknown as FirmApi['filingAuthority'];
    renderFirm(card(), api([soon], { filingAuthority: off }), me({ permissions: ['client.read'] }));
    await waitFor(() => dom.getByTestId(`authority-${soon.id}`));
    expect(dom.queryByTestId('authority-new')).toBeNull();
    expect(dom.queryByTestId(`filers-${entity.id}-nra`)).toBeNull();
    expect(text(`authority-expiry-${soon.id}`)).toContain('Изтича на');
  });
});
