// Weekly sandbox check of the e-mail path (U14). Run by the suspended CronJob `mail-sandbox-check` of the staging
// overlay (scripts/k8s-gen-overlays.mjs); docs/operations/email-production.md, section 8.
//
//   1. POST a synthetic request to the staging notification path (MAIL_CHECK_TRIGGER_URL), carrying a unique token in
//      the subject. The recipient is a sandbox inbox on a reserved test domain, never a real person.
//   2. Poll the sandbox inbox API (MAIL_CHECK_INBOX_URL) until a message with that token arrives (or time out).
//   3. Parse its Authentication-Results header and require spf, dkim and dmarc to pass, aligned with the From domain.
//
// Exit codes: 0 pass, 1 check failed (message arrived, authentication did not pass), 2 not sent or not received,
// 3 configuration missing. No message body or address is printed: only the token, the verdicts and the domains.
// Pure functions are exported for node --test (scripts/mail-sandbox-check.test.mjs).
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** Domains reserved for tests and documentation (RFC 2606 and RFC 6761); the only recipients this check may use. */
export const RESERVED_SUFFIXES = [
  '.test',
  '.example',
  '.invalid',
  '.localhost',
  'example.com',
  'example.net',
  'example.org',
];

/** True when `address` is on a reserved test domain, so a mistake in configuration cannot mail a real person. */
export function isReservedTestAddress(address) {
  const at = String(address).lastIndexOf('@');
  if (at < 1) return false;
  const domain = address.slice(at + 1).toLowerCase();
  return RESERVED_SUFFIXES.some((s) =>
    s.startsWith('.') ? domain.endsWith(s) : domain === s || domain.endsWith(`.${s}`),
  );
}

/** Unique, non-personal subject token for one run. */
export function newToken(now = new Date(), id = randomUUID()) {
  return `mailcheck-${now.toISOString().slice(0, 10)}-${id.slice(0, 8)}`;
}

/** Unfolds header continuation lines and returns the raw header block of a message as [name, value] pairs. */
export function parseHeaders(raw) {
  const head = String(raw)
    .split(/\r?\n\r?\n/, 1)[0]
    .replace(/\r?\n[ \t]+/g, ' ');
  return head
    .split(/\r?\n/)
    .map((line) => {
      const i = line.indexOf(':');
      return i > 0 ? [line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim()] : null;
    })
    .filter(Boolean);
}

/** The domain of an address or of "Name <address>", lower case, or null. */
export function domainOf(value) {
  const m = /@([A-Za-z0-9.-]+)\s*>?\s*$/.exec(String(value ?? '').trim());
  return m ? m[1].toLowerCase() : null;
}

/**
 * Reads one Authentication-Results header (RFC 8601) into { authserv, spf, dkim, dmarc } where each of the three is
 * { result, props } (props: header.d, header.from, smtp.mailfrom, ...). A method that is absent has result 'none'.
 */
export function parseAuthenticationResults(value) {
  const parts = String(value)
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);
  const out = { authserv: parts.shift() ?? '', spf: none(), dkim: none(), dmarc: none() };
  for (const part of parts) {
    const m = /^(spf|dkim|dmarc)\s*=\s*([a-z]+)(.*)$/i.exec(part);
    if (!m) continue;
    const method = m[1].toLowerCase();
    if (method === 'dkim' && out.dkim.result === 'pass') continue; // a passing signature wins over later failures
    out[method] = { result: m[2].toLowerCase(), props: parseProps(m[3]) };
  }
  return out;
}

const none = () => ({ result: 'none', props: {} });

function parseProps(text) {
  const props = {};
  for (const m of text.matchAll(/([a-z]+\.[a-z-]+)\s*=\s*("[^"]*"|[^\s;]+)/gi)) {
    props[m[1].toLowerCase()] = m[2].replace(/^"|"$/g, '').toLowerCase();
  }
  return props;
}

/** Whether `domain` equals `from` or is a subdomain of it (relaxed alignment, DMARC adkim=r / aspf=r). */
export const relaxedAligned = (domain, from) =>
  Boolean(domain && from) &&
  (domain === from || domain.endsWith(`.${from}`) || from.endsWith(`.${domain}`));

/**
 * Judges a received message: the first Authentication-Results header that carries a dmarc verdict is used (the
 * receiving server's own; earlier hops are ignored by taking the topmost). Returns { ok, problems[], summary }.
 */
export function evaluateMessage(raw, { expectedFromDomain } = {}) {
  const headers = parseHeaders(raw);
  const from = domainOf(headers.find(([n]) => n === 'from')?.[1]);
  const results = headers
    .filter(([n]) => n === 'authentication-results')
    .map(([, v]) => parseAuthenticationResults(v));
  const auth = results[0];
  const problems = [];
  if (!auth)
    return { ok: false, problems: ['no Authentication-Results header'], summary: { from } };
  if (expectedFromDomain && from !== expectedFromDomain) {
    problems.push(`From domain is ${from ?? 'missing'}, expected ${expectedFromDomain}`);
  }
  for (const method of ['spf', 'dkim', 'dmarc']) {
    if (auth[method].result !== 'pass') problems.push(`${method}=${auth[method].result}`);
  }
  const dkimDomain = auth.dkim.props['header.d'];
  if (auth.dkim.result === 'pass' && !relaxedAligned(dkimDomain, from)) {
    problems.push(`dkim domain ${dkimDomain ?? 'missing'} is not aligned with From ${from}`);
  }
  const mailFrom = auth.spf.props['smtp.mailfrom'];
  const spfDomain =
    (mailFrom?.includes('@') ? domainOf(mailFrom) : mailFrom) ?? auth.spf.props['smtp.helo'];
  if (auth.spf.result === 'pass' && !relaxedAligned(spfDomain, from)) {
    problems.push(`spf domain ${spfDomain ?? 'missing'} is not aligned with From ${from}`);
  }
  const summary = {
    from,
    spf: auth.spf.result,
    dkim: auth.dkim.result,
    dmarc: auth.dmarc.result,
    dkimDomain: dkimDomain ?? null,
    spfDomain: spfDomain ?? null,
  };
  return { ok: problems.length === 0, problems, summary };
}

/** Reads and validates the environment; returns { config } or { missing: [...] }. */
export function readConfig(env) {
  const need = [
    'MAIL_CHECK_TRIGGER_URL',
    'MAIL_CHECK_TRIGGER_TOKEN',
    'MAIL_CHECK_INBOX_URL',
    'MAIL_CHECK_RECIPIENT',
  ];
  const missing = need.filter((k) => !env[k]);
  if (missing.length) return { missing };
  if (!isReservedTestAddress(env.MAIL_CHECK_RECIPIENT)) {
    return { missing: ['MAIL_CHECK_RECIPIENT (must be on a reserved test domain)'] };
  }
  return {
    config: {
      triggerUrl: env.MAIL_CHECK_TRIGGER_URL,
      triggerToken: env.MAIL_CHECK_TRIGGER_TOKEN,
      inboxUrl: env.MAIL_CHECK_INBOX_URL,
      inboxToken: env.MAIL_CHECK_INBOX_TOKEN ?? '',
      recipient: env.MAIL_CHECK_RECIPIENT,
      expectedFromDomain: (env.MAIL_CHECK_FROM_DOMAIN ?? '').toLowerCase() || undefined,
      timeoutMs: Number(env.MAIL_CHECK_TIMEOUT_SECONDS ?? 300) * 1000,
      pollMs: Number(env.MAIL_CHECK_POLL_SECONDS ?? 10) * 1000,
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The inbox API contract (owner wires a sandbox inbox to it, runbook section 8): GET <inboxUrl>?subject=<token>
 * returns JSON { messages: [{ raw: "<RFC 5322 message>" }] }, newest first, empty until the message arrived.
 */
export async function waitForMessage(
  config,
  token,
  fetchFn = fetch,
  sleepFn = sleep,
  now = Date.now,
) {
  const deadline = now() + config.timeoutMs;
  const headers = config.inboxToken ? { authorization: `Bearer ${config.inboxToken}` } : {};
  while (now() < deadline) {
    const res = await fetchFn(`${config.inboxUrl}?subject=${encodeURIComponent(token)}`, {
      headers,
    });
    if (res.ok) {
      const body = await res.json();
      if (body.messages?.[0]?.raw) return body.messages[0].raw;
    }
    await sleepFn(config.pollMs);
  }
  return null;
}

/** Runs the whole check; returns { code, report }. */
export async function run(env, fetchFn = fetch, sleepFn = sleep, now = Date.now) {
  const read = readConfig(env);
  if (read.missing)
    return { code: 3, report: { error: 'configuration missing', missing: read.missing } };
  const { config } = read;
  const token = newToken();
  const sent = await fetchFn(config.triggerUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.triggerToken}` },
    body: JSON.stringify({
      template: 'mail_sandbox_check',
      recipient: config.recipient,
      subject: token,
    }),
  });
  if (!sent.ok) return { code: 2, report: { token, error: `trigger answered ${sent.status}` } };
  const raw = await waitForMessage(config, token, fetchFn, sleepFn, now);
  if (!raw) return { code: 2, report: { token, error: 'message did not arrive in time' } };
  const verdict = evaluateMessage(raw, { expectedFromDomain: config.expectedFromDomain });
  return { code: verdict.ok ? 0 : 1, report: { token, ...verdict } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, report } = await run(process.env);
  console.log(JSON.stringify(report));
  process.exit(code);
}
