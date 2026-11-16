import { describe, expect, it } from 'vitest';
import { ServiceTokenSource } from '../src/clients/serviceToken.js';

const settings = {
  tokenUrl: 'http://identity.test/oauth2/token',
  clientId: 'taxfiller-bff-service',
  clientSecret: 'secret',
  scope: 'flags:read',
};

function fakeIdentity() {
  const seen: { body: string; authorization: string }[] = [];
  const fetchFn = (async (_url: string, init: RequestInit) => {
    seen.push({
      body: String(init.body),
      authorization: (init.headers as Record<string, string>)['authorization'] as string,
    });
    return new Response(JSON.stringify({ access_token: `t${seen.length}`, expires_in: 300 }), {
      status: 200,
    });
  }) as unknown as typeof fetch;
  return { seen, fetchFn };
}

describe('ServiceTokenSource', () => {
  it('asks for a client-credentials token with the scope and caches it until shortly before expiry', async () => {
    const { seen, fetchFn } = fakeIdentity();
    let now = 1_000_000;
    const source = new ServiceTokenSource(settings, () => now, fetchFn);
    expect(await source.token()).toBe('t1');
    expect(await source.token()).toBe('t1');
    expect(seen).toHaveLength(1);
    expect(seen[0]?.body).toContain('grant_type=client_credentials');
    expect(seen[0]?.body).toContain('scope=flags%3Aread');
    expect(seen[0]?.authorization).toBe(
      `Basic ${Buffer.from('taxfiller-bff-service:secret').toString('base64')}`,
    );
    now += 280_000; // inside the 30 s safety margin
    expect(await source.token()).toBe('t2');
  });

  it('shares one request between concurrent callers', async () => {
    const { seen, fetchFn } = fakeIdentity();
    const source = new ServiceTokenSource(settings, () => 0, fetchFn);
    await Promise.all([source.token(), source.token(), source.token()]);
    expect(seen).toHaveLength(1);
  });

  it('fails when identity refuses, and tries again next time', async () => {
    let status = 401;
    const fetchFn = (async () =>
      status === 200
        ? new Response(JSON.stringify({ access_token: 'ok', expires_in: 60 }))
        : new Response('{}', { status })) as unknown as typeof fetch;
    const source = new ServiceTokenSource(settings, () => 0, fetchFn);
    await expect(source.token()).rejects.toThrow('401');
    status = 200;
    expect(await source.token()).toBe('ok');
  });
});
