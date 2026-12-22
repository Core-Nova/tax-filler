// The BFF's trust in X-Forwarded-For (who may name the client's address): parsed strictly, and never the client's own
// left-most entry in production. Addresses are from the documentation ranges (RFC 5737, RFC 3849).
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { fastifyTrustProxy, trustProxyOf } from '../src/trustProxy.js';

const PROXIES = '198.51.100.0/24';
const PROXY = '198.51.100.7';

describe('TRUST_PROXY', () => {
  it('takes false, a hop count 1 to 5 or a list of addresses and CIDR ranges', () => {
    expect(trustProxyOf('false')?.kind).toBe('none');
    expect(trustProxyOf('2')).toMatchObject({ kind: 'hops', hops: 2 });
    expect(trustProxyOf(` ${PROXIES} , 2001:db8::/32 `)).toMatchObject({
      kind: 'ranges',
      ranges: [PROXIES, '2001:db8::/32'],
    });
    for (const bad of ['0', '9', 'yes', '198.51.100.0/40', '198.51.100/24', 'kong']) {
      expect(trustProxyOf(bad)).toBeUndefined();
    }
  });

  it('refuses true with NODE_ENV=production and anything it cannot read', () => {
    expect(() => loadConfig({ TRUST_PROXY: 'true', NODE_ENV: 'production' })).toThrow(/refused/);
    expect(() => loadConfig({ TRUST_PROXY: 'kong' })).toThrow();
    expect(loadConfig({ TRUST_PROXY: 'true' }).TRUST_PROXY.kind).toBe('all');
    expect(loadConfig({}).TRUST_PROXY.kind).toBe('none');
    expect(loadConfig({ TRUST_PROXY: PROXIES, NODE_ENV: 'production' }).TRUST_PROXY.kind).toBe(
      'ranges',
    );
  });

  it('trusts that many hops, or the addresses in the ranges (an IPv4 peer on a dual-stack socket too)', () => {
    const hops = fastifyTrustProxy({ kind: 'hops', hops: 2, ranges: [] });
    expect([0, 1, 2].map((hop) => hops('198.51.100.1', hop))).toEqual([true, true, false]);
    const ranges = fastifyTrustProxy({ kind: 'ranges', hops: 0, ranges: [PROXIES] });
    expect(ranges(PROXY, 0)).toBe(true);
    const mapped = ['', '', 'FFFF', PROXY].join(':').toLowerCase();
    expect(ranges(mapped, 0)).toBe(true);
    expect(ranges('203.0.113.66', 1)).toBe(false);
    expect(fastifyTrustProxy({ kind: 'none', hops: 0, ranges: [] })('198.51.100.7', 0)).toBe(false);
  });
});
