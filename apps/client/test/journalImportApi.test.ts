import { describe, expect, it, vi } from 'vitest';
import { Api } from '../src/api/client';
import { HttpFirmApi } from '../src/features/firm/api/firmApi';

const CLIENT = '00000000-0000-4000-8000-0000000000c1';

function firmApi(fetchImpl: typeof fetch) {
  return new HttpFirmApi(new Api({ baseUrl: 'https://bff.test', fetchImpl }), () => 'bg');
}

describe('journal calls of the firm API (AF41)', () => {
  it('sends the CSV as it is, as text/csv, not as JSON', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(new Response('{}', { status: 201 })));
    const blob = new Blob(['entry_date;amount\n']);
    await firmApi(fetchImpl).previewJournalImport(CLIENT, 'e1', blob);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      `https://bff.test/api/firm/v1/bookkeeping/journal-imports?client=${CLIENT}&entity=e1`,
    );
    expect(init.body).toBe(blob);
    expect((init.headers as Record<string, string>)['content-type']).toBe('text/csv');
  });

  it('sends the version read as If-Match, and none for a first mapping', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })));
    const api = firmApi(fetchImpl);
    await api.saveAccountMapping(CLIENT, undefined, [], 3);
    await api.saveAccountMapping(CLIENT, undefined, [], 0);
    const heads = fetchImpl.mock.calls.map(
      (c) =>
        ((c as unknown as [string, RequestInit])[1].headers as Record<string, string>)['if-match'],
    );
    expect(heads).toEqual(['"3"', undefined]);
  });
});
