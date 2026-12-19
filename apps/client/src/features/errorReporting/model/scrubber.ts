import { PII_PATTERNS, type PiiPattern } from './patterns.generated';

/**
 * OP01: scrubs an error report on the device, before anything is sent. Mirrors the BFF's scrubber
 * (apps/bff/src/services/errorScrubber.ts):
 *
 * 1. The log pipeline's patterns (generated from deploy/platform/monitoring/log-patterns.json), applied in order with
 *    the capture group replaced.
 * 2. Stricter rules of its own, because an error message is free text: two or more capitalised words in a row (a name),
 *    any Cyrillic word, UUIDs and runs of 6 or more digits. Written with explicit ranges, not `\p{..}`, so they need no
 *    Unicode property support from the JavaScript engine on a phone.
 * 3. A final check on the serialised event: a match drops it.
 */
const CAP = '[A-Z\\u0410-\\u042F][a-z\\u0430-\\u044F]+';
const OWN_RULES: { re: RegExp; replace: string }[] = [
  {
    re: new RegExp(
      `(?<![A-Za-z\\u0400-\\u04FF])${CAP}(?:[ \\t]+${CAP})+(?![A-Za-z\\u0400-\\u04FF])`,
      'g',
    ),
    replace: '[name]',
  },
  { re: /[Ѐ-ӿ]+/g, replace: '[text]' },
  { re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, replace: '[id]' },
  { re: /\d{6,}/g, replace: '[number]' },
];

export const MAX_TEXT = 500;

/** The JavaScript form of an RE2 expression: a leading (?i) becomes the i flag. */
export function toJs(regex: string): RegExp {
  const insensitive = regex.startsWith('(?i)');
  return new RegExp(insensitive ? regex.slice(4) : regex, insensitive ? 'gi' : 'g');
}

export class ClientScrubber {
  constructor(private readonly patterns: readonly PiiPattern[] = PII_PATTERNS) {}

  /** Only the shared patterns, exactly as the log pipeline masks a line. */
  shared(value: string): string {
    let out = value;
    for (const p of this.patterns) {
      out = out.replace(toJs(p.regex), (whole: string, group: string) =>
        whole.replace(group, p.replace),
      );
    }
    return out;
  }

  /** The shared patterns, then the own rules; cut to 500 characters. */
  text(value: string): string {
    let out = this.shared(value);
    for (const rule of OWN_RULES) out = out.replace(rule.re, rule.replace);
    return out.length > MAX_TEXT ? `${out.slice(0, MAX_TEXT)}...` : out;
  }

  /** True when the text still matches a shared pattern (then it must not be sent). */
  leaks(serialised: string): boolean {
    return this.patterns.some((p) => toJs(p.regex).test(serialised));
  }
}
