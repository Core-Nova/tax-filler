// A small S3 client (path style, AWS Signature V4) for the backup scripts: list, read and write objects on the
// local SeaweedFS (docker-compose, k3s local-vm) without an SDK or a downloaded tool. Not for production use.
import { createHash, createHmac } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const encodePath = (p) =>
  p
    .split('/')
    .map((s) =>
      encodeURIComponent(s).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join('/');

/** SigV4 Authorization header for one request; `query` is an object, `headers` the headers to sign (lower-case names). */
export function signRequest({
  method,
  host,
  uriPath,
  query = {},
  headers = {},
  payloadHash,
  accessKey,
  secretKey,
  region = 'us-east-1',
  service = 's3',
  amzDate,
}) {
  const date = amzDate.slice(0, 8);
  const all = { ...headers, host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(all).sort();
  const canonicalHeaders = names.map((n) => `${n}:${String(all[n]).trim()}\n`).join('');
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`)
    .join('&');
  const canonical = [
    method,
    encodePath(uriPath),
    canonicalQuery,
    canonicalHeaders,
    names.join(';'),
    payloadHash,
  ].join('\n');
  const scope = `${date}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, date), region), service), 'aws4_request');
  const signature = createHmac('sha256', key).update(toSign).digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`;
  return { authorization, canonicalQuery, headers: all };
}

const decodeXml = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
const tags = (xml, tag) =>
  [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => decodeXml(m[1]));

/** Bucket names from a ListAllMyBuckets response. */
export const parseBuckets = (xml) => tags(xml, 'Name');
/** {keys:[{key,size}], next} from a ListObjectsV2 response. */
export function parseObjects(xml) {
  const keys = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map((m) => ({
    key: tags(m[1], 'Key')[0],
    size: Number(tags(m[1], 'Size')[0] ?? 0),
  }));
  const truncated = tags(xml, 'IsTruncated')[0] === 'true';
  return { keys, next: truncated ? (tags(xml, 'NextContinuationToken')[0] ?? null) : null };
}

/** A pipeline stage that passes chunks through while feeding a hash and a byte count. */
function hashingPass(hash, tally) {
  return async function* (src) {
    for await (const chunk of src) {
      hash.update(chunk);
      tally.size += chunk.length;
      yield chunk;
    }
  };
}

export class S3Lite {
  constructor({ endpoint, accessKey, secretKey }) {
    this.url = new URL(endpoint);
    this.accessKey = accessKey;
    this.secretKey = secretKey;
  }

  async request(method, uriPath, { query = {}, body = null, expect = [200] } = {}) {
    const payloadHash = sha256Hex(body ?? '');
    const amzDate = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
    const s = signRequest({
      method,
      host: this.url.host,
      uriPath,
      query,
      payloadHash,
      accessKey: this.accessKey,
      secretKey: this.secretKey,
      amzDate,
    });
    const qs = s.canonicalQuery ? `?${s.canonicalQuery}` : '';
    const headers = { ...s.headers, authorization: s.authorization };
    delete headers.host;
    const res = await fetch(`${this.url.origin}${encodePath(uriPath)}${qs}`, {
      method,
      headers,
      body,
    });
    if (!expect.includes(res.status))
      throw new Error(`S3 ${method} ${uriPath} -> HTTP ${res.status}`);
    return res;
  }

  async listBuckets() {
    return parseBuckets(await (await this.request('GET', '/')).text());
  }

  async createBucket(name) {
    await this.request('PUT', `/${name}`, { expect: [200, 409] });
  }

  async listObjects(bucket) {
    const out = [];
    let token = null;
    do {
      const query = { 'list-type': '2', ...(token ? { 'continuation-token': token } : {}) };
      const page = parseObjects(await (await this.request('GET', `/${bucket}`, { query })).text());
      out.push(...page.keys);
      token = page.next;
    } while (token);
    return out;
  }

  /** Streams an object to a file and returns {size, sha256}. */
  async download(bucket, key, file) {
    const res = await this.request('GET', `/${bucket}/${key}`);
    await mkdir(path.dirname(file), { recursive: true });
    const hash = createHash('sha256');
    const tally = { size: 0 };
    const counter = hashingPass(hash, tally);
    await pipeline(Readable.fromWeb(res.body), counter, createWriteStream(file));
    return { size: tally.size, sha256: hash.digest('hex') };
  }

  /** The sha256 of an object read from the store (no file written). */
  async checksum(bucket, key) {
    const res = await this.request('GET', `/${bucket}/${key}`);
    return sha256Hex(Buffer.from(await res.arrayBuffer()));
  }

  /** Uploads a file (read into memory: the local stores hold small development objects). */
  async uploadFile(bucket, key, file) {
    await this.request('PUT', `/${bucket}/${key}`, { body: await readFile(file) });
  }
}
