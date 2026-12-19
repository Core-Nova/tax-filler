import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

/**
 * AF21: a stand-in for the SMS vendor, so a browser spec can read the verification code. notification-service sends texts
 * through its `http` provider (`NOTIFICATION_SMS_PROVIDER=http`, `NOTIFICATION_SMS_URL=<TEXT_SINK_URL>`): a POST of
 * `{channel, to, text}` answered with `{id}`. The sink keeps what it got in memory and nothing leaves this machine. The
 * development sink of the service (`dev`) is never exposed over HTTP, so the tests bring their own.
 *
 * Both projects run in parallel workers and the service has one URL: the first worker to bind the port keeps the texts,
 * the others read them with `GET /texts`. Only synthetic numbers reach it (`syntheticNumber`).
 */
export const TEXT_SINK_PORT = Number(process.env.E2E_TEXT_SINK_PORT ?? 18099);
export const TEXT_SINK_URL = `http://127.0.0.1:${TEXT_SINK_PORT}/texts`;
/** notification-service in the local stack: the signed STOP webhook is called on it directly (the gateway is not in the stack). */
export const NOTIFICATION_URL = process.env.E2E_NOTIFICATION_URL ?? 'http://localhost:8086';

export interface SinkText {
  channel: string;
  to: string;
  text: string;
  at: number;
}

const kept: SinkText[] = [];
const MAX_KEPT = 500;
let server: Server | null = null;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    req.on('data', (chunk: Buffer) => parts.push(chunk));
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

async function keep(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = JSON.parse(await readBody(req)) as Partial<SinkText>;
  if (typeof body.to !== 'string' || typeof body.text !== 'string') {
    res.writeHead(400).end();
    return;
  }
  kept.push({
    channel: String(body.channel ?? 'sms'),
    to: body.to,
    text: body.text,
    // test-quality: allow-clock arrival time of a text from the real service, to tell new texts from old
    at: Date.now(),
  });
  if (kept.length > MAX_KEPT) kept.shift();
  res
    .writeHead(200, { 'content-type': 'application/json' })
    .end(JSON.stringify({ id: `e2e-${randomUUID()}` }));
}

function handle(req: IncomingMessage, res: ServerResponse): void {
  if (req.url !== '/texts') {
    res.writeHead(404).end();
    return;
  }
  if (req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(kept));
    return;
  }
  if (req.method !== 'POST') {
    res.writeHead(405).end();
    return;
  }
  keep(req, res).catch(() => res.writeHead(400).end());
}

/** Binds the sink on 127.0.0.1 unless another worker of the run already did; either way the texts can be read after. */
export function ensureTextSink(): Promise<void> {
  if (server) return Promise.resolve();
  const candidate = createServer(handle);
  return new Promise((resolve, reject) => {
    candidate.once('error', (e: NodeJS.ErrnoException) =>
      e.code === 'EADDRINUSE' ? resolve() : reject(e),
    );
    candidate.listen(TEXT_SINK_PORT, '127.0.0.1', () => {
      server = candidate;
      candidate.unref();
      resolve();
    });
  });
}

async function allTexts(): Promise<SinkText[]> {
  if (server) return kept;
  try {
    return (await (await fetch(TEXT_SINK_URL)).json()) as SinkText[];
  } catch {
    // the worker that held the sink has ended: hold it here from now on (a text it had is lost, the test asks again)
    await ensureTextSink();
    return server ? kept : [];
  }
}

/** The newest code texted to [number] after [since] (ms), waiting up to 30 s for the command to pass NATS. */
export async function codeTextedTo(number: string, since: number): Promise<string> {
  for (let i = 0; i < 120; i += 1) {
    const texts = (await allTexts()).filter((t) => t.to === number && t.at >= since);
    const code = texts.length ? /\b(\d{6})\b/.exec(texts[texts.length - 1]!.text)?.[1] : undefined;
    if (code) return code;
    // test-quality: allow-sleep polls the sink for a text the real service sends
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(
    `no text reached the sink at ${TEXT_SINK_URL}: is notification-service started with NOTIFICATION_SMS_PROVIDER=http, ` +
      'that NOTIFICATION_SMS_URL and the flag notifications.sms?',
  );
}

/**
 * A number of the range kept for drama by Ofcom (+44 7700 900000 to 900999), as identity-service's tests use: never
 * anyone's. Returned as stored (E.164) and as a person might type it.
 */
export function syntheticNumber(): { e164: string; typed: string } {
  const tail = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  return { e164: `+447700900${tail}`, typed: `+44 7700 900 ${tail}` };
}

/** The STOP the vendor's relay would send (AF21 webhook): signed like the service expects, with the shared test secret. */
export async function postStop(secret: string, number: string): Promise<number> {
  const body = JSON.stringify({ eventId: `e2e-${randomUUID()}`, type: 'stop', phone: number });
  // test-quality: allow-clock the service checks the signed timestamp against the real time
  const timestamp = new Date().toISOString();
  const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  const res = await fetch(`${NOTIFICATION_URL}/v1/webhooks/text-events`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-timestamp': timestamp,
      'x-signature': signature,
    },
    body,
  });
  return res.status;
}
