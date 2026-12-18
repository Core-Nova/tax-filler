// S3-compatible destination of the off-machine backup copy (OP10): path-style requests signed with AWS Signature V4
// (signRequest of scripts/lib/s3-lite.mjs), Node's own http/https, no SDK and no CLI. Archives are streamed, never
// read into memory. Keys come from the caller (environment), they are never put into an error message.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { parseObjects, signRequest } from './lib/s3-lite.mjs';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Plain HTTP is allowed only for a local endpoint (tests, a local store); everything off the machine needs TLS. */
export function assertTransportSafe(endpoint) {
  const url = new URL(endpoint);
  if (url.protocol === 'https:') return url;
  if (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname)) return url;
  throw new Error(`S3 endpoint ${url.origin} refused: an off-machine endpoint must use https`);
}

const encodeKey = (key) =>
  key
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/');

/** Sends one signed request; resolves {status, res} with the response stream still unread. */
function send(url, method, uriPath, { query = {}, payloadHash, file = null, size = 0, creds }) {
  const amzDate = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const s = signRequest({
    method,
    host: url.host,
    uriPath,
    query,
    payloadHash,
    accessKey: creds.accessKey,
    secretKey: creds.secretKey,
    region: creds.region,
    amzDate,
  });
  const headers = { ...s.headers, authorization: s.authorization };
  delete headers.host;
  if (file) headers['content-length'] = size;
  const qs = s.canonicalQuery ? `?${s.canonicalQuery}` : '';
  const lib = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        hostname: url.hostname,
        port: url.port || undefined,
        path: `${encodeKey(uriPath)}${qs}`,
        method,
        headers,
      },
      (res) => resolve({ status: res.statusCode, res }),
    );
    req.on('error', reject);
    if (file) createReadStream(file).on('error', reject).pipe(req);
    else req.end();
  });
}

async function readAll(res) {
  const chunks = [];
  for await (const c of res) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

const EMPTY_SHA = createHash('sha256').update('').digest('hex');

export class S3Destination {
  /** cfg: {endpoint, bucket, prefix, region, accessKey, secretKey} */
  constructor(cfg) {
    this.url = assertTransportSafe(cfg.endpoint);
    this.bucket = cfg.bucket;
    this.prefix = cfg.prefix ? `${cfg.prefix.replace(/^\/+|\/+$/g, '')}/` : '';
    this.creds = { accessKey: cfg.accessKey, secretKey: cfg.secretKey, region: cfg.region };
    this.kind = 's3';
  }

  describe() {
    return `s3 ${this.url.origin}/${this.bucket}/${this.prefix}`;
  }

  keyOf(name) {
    return `${this.prefix}${name}`;
  }

  async call(method, key, opts = {}) {
    const uriPath = key === null ? `/${this.bucket}` : `/${this.bucket}/${key}`;
    const r = await send(this.url, method, uriPath, {
      payloadHash: EMPTY_SHA,
      ...opts,
      creds: this.creds,
    });
    return r;
  }

  async fail(what, r) {
    r.res.resume();
    throw new Error(`${what} failed: HTTP ${r.status}`);
  }

  async put(file, name, { size, sha256 }) {
    const r = await this.call('PUT', this.keyOf(name), { payloadHash: sha256, file, size });
    if (r.status !== 200) await this.fail(`upload of ${name}`, r);
    r.res.resume();
  }

  /** Reads the object back and returns {size, sha256}: the checksum is computed from the bytes the store returns. */
  async stat(name) {
    const r = await this.call('GET', this.keyOf(name));
    if (r.status !== 200) await this.fail(`read back of ${name}`, r);
    const hash = createHash('sha256');
    let size = 0;
    for await (const c of r.res) {
      hash.update(c);
      size += c.length;
    }
    return { size, sha256: hash.digest('hex') };
  }

  async list() {
    const names = [];
    let token = null;
    do {
      const query = {
        'list-type': '2',
        prefix: this.prefix,
        ...(token ? { 'continuation-token': token } : {}),
      };
      const r = await this.call('GET', null, { query });
      if (r.status !== 200) await this.fail('listing the destination', r);
      const page = parseObjects(await readAll(r.res));
      names.push(
        ...page.keys.map((k) => k.key.slice(this.prefix.length)).filter((n) => !n.includes('/')),
      );
      token = page.next;
    } while (token);
    return names;
  }

  async remove(name) {
    const r = await this.call('DELETE', this.keyOf(name));
    if (![200, 204].includes(r.status)) await this.fail(`removing ${name}`, r);
    r.res.resume();
  }
}
