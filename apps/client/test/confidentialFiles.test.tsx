// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { DocumentsScreen } from '../src/features/firm/components/DocumentsScreen';
import {
  amlChoices,
  confidentialOf,
  confidentialProblemKey,
  evidenceBody,
} from '../src/features/firm/model/confidential';
import { ApiError } from '../src/api/client';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => vi.useRealTimers());

const click = (id: string) => {
  fireEvent.click(dom.getByTestId(id));
};
const has = (id: string) => dom.queryByTestId(id) !== null;
const status = (key: string) => ({ key, label: key, tone: 'info' as const });
const edit = { key: 'edit', kind: 'edit' } as RecordAction;

const client = record({ id: 'c1', data: { name: 'Client One' }, status: status('client') });

const file = (id: string, data: Record<string, unknown> = {}) =>
  record({
    id,
    version: 3,
    data: {
      name: `${id}.pdf`,
      kind: 'other',
      year: 2026,
      size: 2048,
      clientId: 'c1',
      docStatus: 'new',
      visibility: 'internal',
      revision: 1,
      ...data,
    },
    status: status('received'),
    actions: [edit],
  });

const aml = (id: string, key = 'draft') =>
  record({ id, version: 5, data: { clientId: 'c1' }, status: status(key) });

function api(files: RecordEnvelope[], amls: RecordEnvelope[], over: Partial<FirmApi> = {}) {
  const byType: Record<string, RecordEnvelope[]> = { files, 'aml-files': amls };
  const list = vi.fn((kind: string) =>
    Promise.resolve({ items: byType[kind] ?? [client], nextCursor: null }),
  );
  return fakeApi({ list: list as unknown as FirmApi['list'], ...over });
}

function render(a: FirmApi, permissions: string[]) {
  renderFirm(
    <PlatformProvider adapters={createFakePlatform()}>
      <DocumentsScreen onOpen={vi.fn()} />
    </PlatformProvider>,
    a,
    me({ permissions }),
  );
}

const WRITE = ['firm.read', 'job.write'];
const ALL = ['firm.read', 'job.write', 'aml.write'];

async function ready(id: string) {
  await waitFor(() => dom.getByTestId('doc-client-c1'));
  click('doc-client-c1');
  await waitFor(() => dom.getByTestId(id));
}

describe('confidential files model (V23)', () => {
  it('reads the mark and its reason, and picks the AML files that still take evidence', () => {
    expect(confidentialOf(file('a'))).toEqual({ confidential: false, reason: undefined });
    expect(confidentialOf(file('a', { confidential: true })).reason).toBe('firm');
    expect(
      confidentialOf(file('a', { confidential: true, confidentialReason: 'aml_evidence' })).reason,
    ).toBe('aml_evidence');
    const picked = amlChoices([aml('x'), aml('y', 'submitted'), aml('z', 'approved')]);
    expect(picked.map((c) => [c.id, c.version])).toEqual([['x', 5]]);
  });

  it('names the service codes of a refused call', () => {
    expect(confidentialProblemKey({ status: 409, code: 'confidential_evidence' })?.key).toBe(
      'firm.doc.conf.evidenceFixed',
    );
    expect(confidentialProblemKey({ status: 409, code: 'file_confidential' })?.key).toBe(
      'firm.doc.conf.noShare',
    );
    expect(confidentialProblemKey({ status: 409, code: 'duplicate' })?.key).toBe(
      'firm.doc.conf.duplicate',
    );
    expect(confidentialProblemKey({ status: 409 })?.key).toBe('firm.eng.conflict');
    expect(confidentialProblemKey({ status: 403 })?.key).toBe('firm.guard.forbidden');
    expect(confidentialProblemKey({ status: 422 })?.key).toBe('firm.eng.invalid');
    expect(confidentialProblemKey({ status: 500 })?.key).toBe('firm.guard.failed');
  });
});

describe('the confidential control of a file (V26)', () => {
  it('asks first, says sharing stops, then marks with the file version', async () => {
    const mark = vi.fn(() => Promise.resolve(file('f1', { confidential: true })));
    render(api([file('f1')], [], { markFileConfidential: mark }), WRITE);
    await ready('file-mark-f1');
    expect(mark).not.toHaveBeenCalled();
    click('file-mark-f1');
    expect(dom.getByRole('alertdialog').textContent).toContain('контакта в портала');
    click('confirm-file-mark-f1-yes');
    await waitFor(() => {
      expect(mark).toHaveBeenCalledWith('f1', 3);
    });
  });

  it('shows the badge, disables sharing with a reason and offers to take the mark away', async () => {
    const unmark = vi.fn(() => Promise.resolve(file('f1')));
    const f = file('f1', { confidential: true, confidentialReason: 'firm' });
    render(api([f], [], { unmarkFileConfidential: unmark }), WRITE);
    await ready('file-confidential-f1');
    expect(dom.getByTestId('file-confidential-f1').textContent).toBe('Поверителен');
    expect(dom.getByTestId('file-share-f1').getAttribute('aria-disabled')).toBe('true');
    expect(dom.getByTestId('file-share-reason-f1').textContent).toContain('не се споделя');
    click('file-unmark-f1');
    await waitFor(() => {
      expect(unmark).toHaveBeenCalledWith('f1', 3);
    });
  });

  it('gives evidence no way to take the mark away', async () => {
    const f = file('f1', { confidential: true, confidentialReason: 'aml_evidence' });
    render(api([f], []), ALL);
    await ready('file-confidential-f1');
    expect(dom.getByTestId('file-confidential-f1').textContent).toContain('доказателство');
    expect(has('file-unmark-f1')).toBe(false);
    expect(has('file-mark-f1')).toBe(false);
    expect(has('file-conf-fixed-f1')).toBe(true);
  });

  it('hides both controls from a member without the permission', async () => {
    render(api([file('f1')], []), ['firm.read']);
    await ready('file-share-f1');
    expect(has('file-mark-f1')).toBe(false);
    expect(has('file-evidence-f1')).toBe(false);
  });

  it('shows the service refusal of a mark that cannot go', async () => {
    const unmark = vi.fn(() => Promise.reject(new ApiError(409, 'confidential_evidence')));
    render(
      api([file('f1', { confidential: true })], [], { unmarkFileConfidential: unmark }),
      WRITE,
    );
    await ready('file-unmark-f1');
    click('file-unmark-f1');
    await waitFor(() => {
      expect(unmark).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(dom.getByTestId('files-notice').textContent).toContain('остава поверителен');
    });
  });
});

describe('attaching a file as evidence (V26)', () => {
  it('needs the aml permission', async () => {
    render(api([file('f1')], [aml('a1')]), WRITE);
    await ready('file-mark-f1');
    expect(has('file-evidence-f1')).toBe(false);
  });

  it('lists only AML files that take evidence, then attaches with the kind after a confirmation', async () => {
    const attach = vi.fn(() => Promise.resolve(aml('a1')));
    render(api([file('f1')], [aml('a1'), aml('a2', 'approved')], { addAmlDocument: attach }), ALL);
    await ready('file-evidence-f1');
    click('file-evidence-f1');
    await waitFor(() => dom.getByTestId('evidence-aml-f1-a1'));
    expect(has('evidence-aml-f1-a2')).toBe(false);
    expect(dom.getByTestId('evidence-attach-f1').getAttribute('aria-disabled')).toBe('true');
    click('evidence-aml-f1-a1');
    click('evidence-kind-f1-id_card');
    click('evidence-attach-f1');
    expect(dom.getByRole('alertdialog').textContent).toContain('не може да се махне');
    click('confirm-evidence-attach-f1-yes');
    await waitFor(() => {
      expect(attach).toHaveBeenCalledWith('a1', 5, { documentId: 'f1', kind: 'id_card' });
    });
  });

  it('takes the expiry day of an identity document and refuses one that is not a day (AF33)', async () => {
    const attach = vi.fn(() => Promise.resolve(aml('a1')));
    render(api([file('f1')], [aml('a1')], { addAmlDocument: attach }), ALL);
    await ready('file-evidence-f1');
    click('file-evidence-f1');
    await waitFor(() => dom.getByTestId('evidence-aml-f1-a1'));
    click('evidence-aml-f1-a1');
    expect(has('evidence-expires-f1')).toBe(false);
    click('evidence-kind-f1-id_card');
    fireEvent.change(dom.getByTestId('evidence-expires-f1'), { target: { value: '31.12.2031' } });
    click('evidence-attach-f1');
    click('confirm-evidence-attach-f1-yes');
    await waitFor(() => {
      expect(dom.getByText('Въведи дата във вида ГГГГ-ММ-ДД.')).toBeTruthy();
    });
    expect(attach).not.toHaveBeenCalled();
    fireEvent.change(dom.getByTestId('evidence-expires-f1'), { target: { value: '2031-12-31' } });
    click('evidence-attach-f1');
    click('confirm-evidence-attach-f1-yes');
    await waitFor(() => {
      expect(attach).toHaveBeenCalledWith('a1', 5, {
        documentId: 'f1',
        kind: 'id_card',
        expiresOn: '2031-12-31',
      });
    });
  });

  it('keeps an expiry day for an identity document only', () => {
    expect(evidenceBody('f1', 'other', '2031-01-01')).toEqual({
      ok: true,
      body: { documentId: 'f1', kind: 'other' },
    });
    expect(evidenceBody('f1', 'id_card', ' ')).toEqual({
      ok: true,
      body: { documentId: 'f1', kind: 'id_card' },
    });
    expect(evidenceBody('f1', 'id_card', '2031-02-30x')).toEqual({ ok: false });
    expect(evidenceBody('f1', 'id_card', ' 2031-02-01 ')).toEqual({
      ok: true,
      body: { documentId: 'f1', kind: 'id_card', expiresOn: '2031-02-01' },
    });
  });

  it('says so when the client has no AML file that takes evidence', async () => {
    render(api([file('f1')], [aml('a2', 'submitted')]), ALL);
    await ready('file-evidence-f1');
    click('file-evidence-f1');
    await waitFor(() => dom.getByTestId('evidence-empty-f1'));
    expect(has('evidence-aml-f1-a2')).toBe(false);
  });
});
