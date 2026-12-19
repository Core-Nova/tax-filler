/**
 * The only way the client writes to the device log (MB11). A phone's log can be read over a cable, in a bug report or by
 * another app on old Android versions, so nothing personal may reach it: the eslint rule `no-console` fails anywhere else,
 * and `test/deviceLogs.test.ts` fails on a `console.` call outside this file.
 *
 * A message is a fixed event code (`sync.failed`) plus at most one detail: a number (HTTP status), an error's class name
 * (never its message, which may carry a value) or a short text that is scrubbed with the same patterns as the server log
 * pipeline (deploy/platform/monitoring/log-patterns.json; a test keeps the two lists equal).
 */

/** Same expressions as `log-patterns.json` (RE2 there, JavaScript here; the subset is the same). */
export const SCRUB_PATTERNS: readonly { kind: string; regex: string; replace: string }[] = [
  {
    kind: 'token',
    regex: String.raw`\b(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*)`,
    replace: '[token]',
  },
  {
    kind: 'bearer',
    regex: String.raw`(?i)\bbearer\s+([A-Za-z0-9._~+/=-]{8,})`,
    replace: '[token]',
  },
  {
    kind: 'iban',
    regex: String.raw`\b([A-Z]{2}[0-9]{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?)\b`,
    replace: '[iban]',
  },
  {
    kind: 'email',
    regex: String.raw`\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b`,
    replace: '[email]',
  },
  { kind: 'phone-intl', regex: String.raw`(\+[1-9](?:[ -]?[0-9]){8,14})\b`, replace: '[phone]' },
  {
    kind: 'egn',
    regex: String.raw`\b((?:[2-9][0-9](?:0[1-9]|1[0-2])|[0-9]{2}(?:4[1-9]|5[0-2]))(?:0[1-9]|[12][0-9]|3[01])[0-9]{4})\b`,
    replace: '[personal-number]',
  },
  {
    kind: 'phone-bg',
    regex: String.raw`\b(0[89][0-9]{2}[ -]?[0-9]{3}[ -]?[0-9]{3}|0[89][0-9][ -]?[0-9]{3}[ -]?[0-9]{4})\b`,
    replace: '[phone]',
  },
];

const MAX_DETAIL = 120;
const EVENT_CODE = /^[a-z0-9][a-z0-9_.-]{0,63}$/;

function toJs(regex: string): RegExp {
  const insensitive = regex.startsWith('(?i)');
  return new RegExp(insensitive ? regex.slice(4) : regex, insensitive ? 'gi' : 'g');
}

/** Masks every personal-data pattern in a text and cuts it to a short length. */
export function scrubForLog(text: string): string {
  let out = text;
  for (const p of SCRUB_PATTERNS) {
    out = out.replace(toJs(p.regex), (whole: string, group: string) =>
      whole.replace(group, p.replace),
    );
  }
  return out.length > MAX_DETAIL ? `${out.slice(0, MAX_DETAIL)}...` : out;
}

/** What may be said about a failure: a number, an error's class name, or a scrubbed short text. */
export function describeDetail(detail: unknown): string {
  if (detail === undefined || detail === null) return '';
  if (typeof detail === 'number' || typeof detail === 'boolean') return String(detail);
  if (typeof detail === 'string') return scrubForLog(detail);
  if (detail instanceof Error) return detail.name;
  return 'object';
}

export type DeviceLogLevel = 'warn' | 'error';

/** The line that is written: the event code, then the detail when there is one. */
export function formatLogLine(event: string, detail?: unknown): string {
  const code = EVENT_CODE.test(event) ? event : 'invalid-event';
  const text = describeDetail(detail);
  return text ? `[taxfiller] ${code}: ${text}` : `[taxfiller] ${code}`;
}

export function deviceLog(level: DeviceLogLevel, event: string, detail?: unknown): void {
  const line = formatLogLine(event, detail);
  if (level === 'warn') console.warn(line);
  else console.error(line);
}
