import { describe, expect, it, vi } from 'vitest';
import { Api } from '../src/api/client';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function api(responses: Response[]) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: String(init?.method),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return responses[Math.min(calls.length - 1, responses.length - 1)]!.clone();
  });
  const client = new Api({
    baseUrl: 'http://bff',
    fetchImpl: fetchImpl as unknown as typeof fetch,
    sleep: async () => undefined,
    random: () => 0,
  });
  return { client, calls };
}

describe('createCase with a jurisdiction (CY17)', () => {
  it('sends nothing when neither country nor year is named (the registry decides)', async () => {
    const { client, calls } = api([json({ id: 'c1' })]);
    await client.createCase();
    expect(calls[0]?.body).toEqual({});
  });

  it('sends the year alone as before', async () => {
    const { client, calls } = api([json({ id: 'c1' })]);
    await client.createCase(2026);
    expect(calls[0]?.body).toEqual({ taxYear: 2026 });
  });

  it('sends the chosen country and year', async () => {
    const { client, calls } = api([json({ id: 'c1' })]);
    await client.createCase(2025, 'BG');
    expect(calls[0]?.body).toEqual({ country: 'BG', taxYear: 2025 });
  });

  it('finds the existing case of that country and year when an accountant is refused', async () => {
    const { client } = api([
      json({ code: 'permission_missing' }, 403),
      json([
        { id: 'de', taxYear: 2025, jurisdiction: { country: 'DE', taxYear: 2025 } },
        { id: 'bg', taxYear: 2025, jurisdiction: { country: 'BG', taxYear: 2025 } },
      ]),
    ]);
    expect((await client.createCase(2025, 'BG')).id).toBe('bg');
  });
});

describe('jurisdictions', () => {
  it('reads the registry list from the BFF', async () => {
    const listing = { jurisdictions: [], default: null };
    const { client, calls } = api([json(listing)]);
    expect(await client.jurisdictions()).toEqual(listing);
    expect(calls[0]).toMatchObject({ url: 'http://bff/api/v1/jurisdictions', method: 'GET' });
  });
});
