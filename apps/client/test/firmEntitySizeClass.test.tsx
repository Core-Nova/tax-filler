// @vitest-environment jsdom
import type { SaftReadiness } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BridgesCard } from '../src/features/firm/components/BridgesCard';
import { saftFormFor, storedSizeClass, EMPTY_SAFT_FORM } from '../src/features/firm/model/bridges';
import { fieldsFor } from '../src/features/firm/model/recordFields';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { fromDraft, mergePatch, toDraft } from '../src/features/records';
import { fakeApi, record, renderFirm } from './firmFixtures';

// AF41: an entity's size class is held by practice-service, edited on the entity's form and prefills the SAF-T check.

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const click = (id: string) => fireEvent.click(dom.getByTestId(id));

const entity = (data: Record<string, unknown>) =>
  record({
    type: 'entity',
    data: { clientId: CLIENT, name: 'Example Ltd', entityKind: 'company', ...data },
  });

beforeEach(() => {
  setFlagOverride('firm.bookkeeping_bridges', true);
});
afterEach(() => {
  setFlagOverride('firm.bookkeeping_bridges', undefined);
});

function fields() {
  return fieldsFor('entities', entity({}));
}

describe('the entity form', () => {
  it('offers the size class with an empty choice and its date', () => {
    const size = fields().find((f) => f.key === 'sizeClass');
    expect(size?.kind).toBe('enum');
    expect(size?.options?.map((o) => o.value)).toEqual(['', 'micro', 'small', 'medium', 'large']);
    expect(size?.options?.[0]?.label.en).toBe('Not set');
    expect(fields().find((f) => f.key === 'sizeClassAsOf')?.kind).toBe('date');
  });

  it('saves a chosen class with its date and clears both with the empty choice', () => {
    const before = entity({}).data;
    const draft = { ...toDraft(before, fields()), sizeClass: 'small', sizeClassAsOf: '2025-12-31' };
    expect(mergePatch(before, fromDraft(before, draft, fields()))).toEqual({
      sizeClass: 'small',
      sizeClassAsOf: '2025-12-31',
    });
    const sized = entity({ sizeClass: 'small', sizeClassAsOf: '2025-12-31' }).data;
    expect(toDraft(sized, fields())['sizeClass']).toBe('small');
    const cleared = { ...toDraft(sized, fields()), sizeClass: '', sizeClassAsOf: '' };
    expect(mergePatch(sized, fromDraft(sized, cleared, fields()))).toEqual({
      sizeClass: null,
      sizeClassAsOf: null,
    });
  });
});

describe('the stored size class', () => {
  it('is read from the chosen entity, or from the only one', () => {
    const sized = entity({ sizeClass: 'medium', sizeClassAsOf: '2025-12-31' });
    const plain = entity({});
    expect(storedSizeClass([sized, plain], sized.id)).toEqual({
      sizeClass: 'medium',
      asOf: '2025-12-31',
    });
    expect(storedSizeClass([sized, plain], plain.id)).toBeUndefined();
    expect(storedSizeClass([sized], undefined)?.sizeClass).toBe('medium');
    expect(storedSizeClass([sized, plain], undefined)).toBeUndefined();
  });

  it('is ignored when unknown or undated', () => {
    expect(
      storedSizeClass([entity({ sizeClass: 'huge', sizeClassAsOf: '2025-12-31' })], undefined),
    ).toBeUndefined();
    expect(storedSizeClass([entity({ sizeClass: 'small' })], undefined)).toBeUndefined();
  });

  it('prefills the form, else leaves it empty', () => {
    expect(saftFormFor({ sizeClass: 'small', asOf: '2025-12-31' }).sizeClass).toBe('small');
    expect(saftFormFor(undefined)).toEqual(EMPTY_SAFT_FORM);
  });
});

describe('the SAF-T readiness check of the bridges card', () => {
  const found = {
    clientId: CLIENT,
    entityId: null,
    asOf: '2026-12-01',
    table: 'BG-2026',
    currency: 'BGN',
    status: 'undetermined',
    noLaterThan: '2030-01',
  } as SaftReadiness;
  const stored = { sizeClass: 'small', asOf: '2025-12-31' } as const;
  const ENTITY = '00000000-0000-4000-8000-0000000000e1';

  it('starts from the stored class, shows its date and sends it unchanged', async () => {
    const saftReadiness = vi.fn(() => Promise.resolve(found));
    renderFirm(
      <BridgesCard clientId={CLIENT} entityId={ENTITY} stored={stored} />,
      fakeApi({ saftReadiness }),
    );
    expect(dom.getByTestId('saft-stored').textContent).toContain('2025-12-31');
    expect(dom.getByTestId('saft-stored').textContent).toContain('Малко');
    click('saft-check');
    await waitFor(() => dom.getByTestId('saft-result'));
    expect(saftReadiness).toHaveBeenCalledWith({
      clientId: CLIENT,
      entityId: ENTITY,
      sizeClass: 'small',
    });
  });

  it('lets the member change the prefilled class before the check', async () => {
    const saftReadiness = vi.fn(() => Promise.resolve(found));
    renderFirm(
      <BridgesCard clientId={CLIENT} entityId={ENTITY} stored={stored} />,
      fakeApi({ saftReadiness }),
    );
    click('saft-size-large');
    click('saft-check');
    await waitFor(() => dom.getByTestId('saft-result'));
    expect(saftReadiness).toHaveBeenCalledWith({
      clientId: CLIENT,
      entityId: ENTITY,
      sizeClass: 'large',
    });
    expect(dom.getByTestId('saft-stored').textContent).toContain('2025-12-31');
  });

  it('asks for a class when none is stored', () => {
    renderFirm(
      <BridgesCard clientId={CLIENT} entityId={undefined} stored={undefined} />,
      fakeApi(),
    );
    expect(dom.queryByTestId('saft-stored')).toBeNull();
    click('saft-check');
    expect(dom.getByTestId('saft-problem').textContent).toContain('размер');
  });
});
