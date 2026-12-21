import { describe, expect, it } from 'vitest';
import type { RecordCall, RecordUpstream } from '../src/clients/records.js';
import { isRecordType, RECORD_OWNERS } from '../src/models/records.js';
import { languageOf, RecordProxy, recordCall, withLabels } from '../src/services/records.js';

const envelope = (statusKey: string, actions: string[]) => ({
  id: '00000000-0000-0000-0000-000000000001',
  type: 'members',
  version: 3,
  firmId: '00000000-0000-0000-0000-0000000000f1',
  data: {},
  status: { key: statusKey, tone: 'success' },
  actions: actions.map((key) => ({ key, kind: 'transition' })),
  lock: null,
});

class FakeUpstream implements RecordUpstream {
  calls: { service: string; call: RecordCall }[] = [];
  constructor(private readonly answer: { status: number; body: unknown }) {}
  async call(service: string, _token: string, call: RecordCall) {
    this.calls.push({ service, call });
    return this.answer;
  }
}

describe('record routes (AX05)', () => {
  it('every record type of the contract has an owner', () => {
    expect(isRecordType('members')).toBe(true);
    expect(isRecordType('constructor')).toBe(false);
    expect(RECORD_OWNERS.jobs).toBe('work');
    expect(RECORD_OWNERS['aml-files']).toBe('compliance');
  });

  it('builds the upstream call: path, method and only the headers the operation takes', () => {
    const headers = { ifMatch: '"3"', idempotencyKey: 'k-1' };
    expect(recordCall('jobs', { kind: 'edit', id: 'a/b', body: { title: 'x' } }, headers)).toEqual({
      method: 'PATCH',
      path: '/v1/jobs/a%2Fb',
      body: { title: 'x' },
      headers: { 'if-match': '"3"', 'content-type': 'application/merge-patch+json' },
    });
    expect(recordCall('jobs', { kind: 'create', body: {} }, headers).headers).toEqual({
      'idempotency-key': 'k-1',
    });
    expect(recordCall('jobs', { kind: 'list', query: 'status=review' }, headers)).toEqual({
      method: 'GET',
      path: '/v1/jobs?status=review',
      headers: {},
    });
    expect(
      recordCall('jobs', { kind: 'transition', id: 'j1', body: { to: 'review' } }, headers).path,
    ).toBe('/v1/jobs/j1/transitions');
    expect(recordCall('jobs', { kind: 'history', id: 'j1', query: '' }, {}).path).toBe(
      '/v1/jobs/j1/history',
    );
    expect(recordCall('jobs', { kind: 'delete', id: 'j1' }, headers)).toMatchObject({
      method: 'DELETE',
      headers: { 'if-match': '"3"' },
    });
  });

  it('labels status and actions in the asked language, keeps unknown keys and existing labels', () => {
    type Labelled = { status: { label?: string }; actions: { key: string; label?: string }[] };
    const labelled = withLabels(
      envelope('active', ['deactivate', 'teleport']),
      'members',
      'en',
    ) as Labelled;
    expect(labelled.status.label).toBe('Active');
    expect(labelled.actions.map((a) => a.label)).toEqual(['Deactivate', undefined]);
    const page = withLabels(
      { items: [envelope('inactive', [])], nextCursor: null },
      'members',
      'bg',
    ) as {
      items: { status: { label: string } }[];
    };
    expect(page.items[0]?.status.label).toBe('Неактивен');
    expect(languageOf('en-GB,en;q=0.9')).toBe('en');
    expect(languageOf(undefined)).toBe('bg');
  });

  it('labels an e-mail waiting for a send check and its two confirm actions in both languages (AX08)', () => {
    type Labelled = { status: { label?: string }; actions: { key: string; label?: string }[] };
    const keys = ['confirm_sent', 'confirm_not_sent'];
    const en = withLabels(envelope('send_check', keys), 'mail', 'en') as Labelled;
    expect(en.status.label).toBe('Check sending');
    expect(en.actions.map((a) => a.label)).toEqual(['It was sent', 'It was not sent']);
    const bg = withLabels(envelope('send_check', keys), 'mail', 'bg') as Labelled;
    expect(bg.status.label).toBe('Провери изпращането');
    expect(bg.actions.map((a) => a.label)).toEqual(['Изпратено е', 'Не е изпратено']);
  });

  it('forwards to the owning service and passes problems through unchanged', async () => {
    const ok = new FakeUpstream({ status: 200, body: envelope('active', []) });
    const res = await new RecordProxy(ok).forward(
      't',
      'members',
      { kind: 'read', id: 'm1' },
      {},
      'bg',
    );
    expect(ok.calls[0]?.service).toBe('identity');
    expect((res.body as { status: { label: string } }).status.label).toBe('Активен');
    const problem = { code: 'record_changed', status: 409, currentVersion: 4 };
    const stale = new FakeUpstream({ status: 409, body: problem });
    const conflict = await new RecordProxy(stale).forward(
      't',
      'jobs',
      { kind: 'delete', id: 'j1' },
      { ifMatch: '"3"' },
      'bg',
    );
    expect(conflict).toEqual({ status: 409, body: problem });
  });
});
