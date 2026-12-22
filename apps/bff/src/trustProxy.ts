import { BlockList, isIP } from 'node:net';

/**
 * Which proxies in front of the BFF may name the client's address (`X-Forwarded-For`): `none` (the socket's peer is the
 * client), `hops` (the client is that many addresses from the socket), `ranges` (the client is the right-most address
 * outside these proxy addresses and CIDR ranges) or `all` (the left-most address, which the client writes herself: only
 * for local development, refused with `NODE_ENV=production`).
 */
export interface TrustProxy {
  kind: 'none' | 'all' | 'hops' | 'ranges';
  hops: number;
  ranges: string[];
}

const NONE: TrustProxy = { kind: 'none', hops: 0, ranges: [] };
const CIDR = /^([0-9a-fA-F:.]+)(?:\/(\d{1,3}))?$/;

/** An address or CIDR range as `[address, prefix, family]`, or undefined when it is not one. */
function rangeOf(entry: string): [string, number, 4 | 6] | undefined {
  const match = CIDR.exec(entry);
  const address = match?.[1];
  if (!address) return undefined;
  const family = isIP(address);
  if (family !== 4 && family !== 6) return undefined;
  const widest = family === 4 ? 32 : 128;
  const bits = match[2] === undefined ? widest : Number(match[2]);
  return bits <= widest ? [address, bits, family] : undefined;
}

/**
 * Reads `TRUST_PROXY`: `false`, `true`, a hop count 1 to 5, or a comma-separated list of addresses and CIDR ranges.
 * Undefined for anything else (the config then refuses to load).
 */
export function trustProxyOf(raw: string): TrustProxy | undefined {
  const value = raw.trim();
  if (value === 'false' || value === '') return NONE;
  if (value === 'true') return { ...NONE, kind: 'all' };
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    return hops >= 1 && hops <= 5 ? { ...NONE, kind: 'hops', hops } : undefined;
  }
  const ranges = value.split(',').map((e) => e.trim());
  return ranges.every((r) => rangeOf(r) !== undefined)
    ? { ...NONE, kind: 'ranges', ranges }
    : undefined;
}

/** `::ffff:10.0.0.1` (an IPv4 peer on a dual-stack socket) as the IPv4 address it is. */
function plain(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  return mapped?.[1] ?? address;
}

function rangeCheck(ranges: string[]): (address: string) => boolean {
  const list = new BlockList();
  for (const entry of ranges) {
    const range = rangeOf(entry);
    if (range) list.addSubnet(range[0], range[1], range[2] === 4 ? 'ipv4' : 'ipv6');
  }
  return (address) => {
    const ip = plain(address);
    const family = isIP(ip);
    return family !== 0 && list.check(ip, family === 4 ? 'ipv4' : 'ipv6');
  };
}

/**
 * Fastify's `trustProxy` as a function of (address, hop): hop 0 is the socket's peer, then `X-Forwarded-For` from the
 * right. Fastify takes the first address this does not trust as `req.ip`.
 */
export function fastifyTrustProxy(trust: TrustProxy): (address: string, hop: number) => boolean {
  if (trust.kind === 'hops') return (_address, hop) => hop < trust.hops;
  if (trust.kind === 'ranges') {
    const inRanges = rangeCheck(trust.ranges);
    return (address) => inRanges(address);
  }
  const all = trust.kind === 'all';
  return () => all;
}
