import { describe, expect, it } from 'vitest';
import { LIFECYCLE_SERVICES, LISTED_STATUSES } from '../src/models/recordKinds.js';
import { RECORD_OWNERS, type RecordType } from '../src/models/records.js';
import { RecordKindsCache } from '../src/services/recordKindsCache.js';
import { servedKinds, workflowKinds } from '../src/services/workflows.js';

const job = {
  type: 'job',
  initialStatus: 'waiting',
  statuses: [{ key: 'waiting', tone: 'warning', terminal: false }, { key: 7 }],
  transitions: [{ key: 'start', from: ['waiting'], to: 'in_progress' }, { key: 'broken' }],
};

describe('record kinds of the Workflows page (AF52)', () => {
  it('lists statuses in the BFF only for kinds whose service does not serve them', () => {
    const listed = Object.keys(LISTED_STATUSES) as RecordType[];
    expect(listed.filter((t) => LIFECYCLE_SERVICES.includes(RECORD_OWNERS[t]))).toEqual([]);
  });

  it('reads a service answer, leaving out what is not in the contract shape', () => {
    const kinds = servedKinds(200, { kinds: [job, { type: 'task' }] });
    expect([...(kinds?.keys() ?? [])]).toEqual(['job']);
    expect(kinds?.get('job')?.statuses).toEqual([{ key: 'waiting', terminal: false }]);
    expect(kinds?.get('job')?.transitions).toEqual([
      { key: 'start', from: ['waiting'], to: 'in_progress' },
    ]);
    expect(servedKinds(200, {})).toBeNull();
    expect(servedKinds(403, { kinds: [job] })).toBeNull();
  });

  it('merges per service: served, listed, and unavailable when the service did not answer', () => {
    const served = workflowKinds('en', new Map([['work', servedKinds(200, { kinds: [job] })]]));
    expect(served.find((k) => k.type === 'jobs')).toMatchObject({
      origin: 'service',
      transitions: [{ key: 'start' }],
    });
    expect(served.find((k) => k.type === 'tasks')).toMatchObject({
      origin: 'unavailable',
      statuses: [],
    });
    expect(served.find((k) => k.type === 'clients')).toMatchObject({ origin: 'bff' });
    const away = workflowKinds('en', new Map([['work', null]]));
    expect(away.filter((k) => k.service === 'work').every((k) => k.origin === 'unavailable')).toBe(
      true,
    );
  });

  it('keeps an answer for the time given, never a failure', async () => {
    let now = 0;
    let calls = 0;
    let fail = true;
    const cache = new RecordKindsCache(
      async () => {
        calls += 1;
        if (fail) throw new Error('down');
        return servedKinds(200, { kinds: [job] });
      },
      1000,
      () => now,
    );
    expect(await cache.kinds('work', 't')).toBeNull();
    fail = false;
    expect((await cache.kinds('work', 't'))?.has('job')).toBe(true);
    now = 999;
    await cache.kinds('work', 't');
    expect(calls).toBe(2);
    now = 1000;
    await cache.kinds('work', 't');
    expect(calls).toBe(3);
    const all = await cache.all(['work', 'billing'], 't');
    expect(all.get('billing')?.has('job')).toBe(true);
  });
});
