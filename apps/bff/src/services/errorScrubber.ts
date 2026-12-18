import { readFileSync } from 'node:fs';
import type { ErrorEvent, ExtraValue } from '../models/errorEvent.js';

/**
 * OP01: scrubs an error report before it leaves the process.
 *
 * 1. The SAME patterns the log pipeline masks (deploy/platform/monitoring/log-patterns.json, Y13; read here, never
 *    copied), applied as scripts/log-pii-patterns.mjs `maskLine` applies them: in order, the capture group replaced.
 * 2. Stricter rules of its own, because an error message is free text: two or more capitalised words in a row (a
 *    name), any Cyrillic word, UUIDs and runs of 6 or more digits.
 * 3. A final check: the serialised event must match none of the shared patterns, else the event is dropped.
 * Any exception while scrubbing drops the event too (the caller gets null).
 */
export interface PiiPattern {
  kind: string;
  regex: string;
  replace: string;
}

/** Where the pattern file sits in the repository and in the image (the Dockerfile copies it to the same place). */
export const REPOSITORY_PATTERNS = new URL(
  '../../../../deploy/platform/monitoring/log-patterns.json',
  import.meta.url,
);

/** Reads the shared pattern list; throws when the file is missing or holds no patterns. */
export function loadPatterns(file: string | URL = REPOSITORY_PATTERNS): PiiPattern[] {
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { patterns?: PiiPattern[] };
  const patterns = parsed.patterns ?? [];
  if (!patterns.length) throw new Error('no redaction patterns');
  return patterns;
}

/** The JavaScript form of an RE2 expression, as in scripts/log-pii-patterns.mjs: a leading (?i) becomes the i flag. */
export function toJs(regex: string): RegExp {
  const insensitive = regex.startsWith('(?i)');
  return new RegExp(insensitive ? regex.slice(4) : regex, insensitive ? 'gi' : 'g');
}

const OWN_RULES: { re: RegExp; replace: string }[] = [
  // a name: two or more capitalised words (Latin or Cyrillic) in a row
  { re: /(?<!\p{L})\p{Lu}\p{Ll}+(?:[ \t]+\p{Lu}\p{Ll}+)+(?!\p{L})/gu, replace: '[name]' },
  // any Cyrillic word: free text typed by a person (addresses, names, notes)
  { re: /\p{Script=Cyrillic}+/gu, replace: '[text]' },
  { re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, replace: '[id]' },
  { re: /\d{6,}/g, replace: '[number]' },
];

const MAX_TEXT = 500;
const MAX_EXTRA_KEYS = 20;

export class ErrorScrubber {
  constructor(private readonly patterns: PiiPattern[]) {}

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

  /** The shared patterns (as the logs), then the reporter's own rules; cut to 500 characters. */
  text(value: string): string {
    let out = this.shared(value);
    for (const rule of OWN_RULES) out = out.replace(rule.re, rule.replace);
    return out.length > MAX_TEXT ? `${out.slice(0, MAX_TEXT)}...` : out;
  }

  /** Scalar extras only, at most 20, keys and string values scrubbed; objects and arrays are left out. */
  extra(values: Record<string, unknown> | undefined): Record<string, ExtraValue> {
    const out: Record<string, ExtraValue> = {};
    for (const [key, value] of Object.entries(values ?? {}).slice(0, MAX_EXTRA_KEYS)) {
      const safeKey = this.text(key);
      if (typeof value === 'string') out[safeKey] = this.text(value);
      else if (typeof value === 'number' || typeof value === 'boolean') out[safeKey] = value;
    }
    return out;
  }

  /** True when the serialised event still matches a shared pattern (then it must not be sent). */
  leaks(event: ErrorEvent): boolean {
    const text = JSON.stringify(event);
    return this.patterns.some((p) => toJs(p.regex).test(text));
  }

  /** The event with every free-text field scrubbed, or null when scrubbing failed or something still matches. */
  event(event: ErrorEvent): ErrorEvent | null {
    try {
      const scrubbed: ErrorEvent = {
        ...event,
        tags: Object.fromEntries(Object.entries(event.tags).map(([k, v]) => [k, this.text(v)])),
        exception: {
          values: event.exception.values.map((x) => ({
            ...x,
            type: this.text(x.type),
            value: this.text(x.value),
          })),
        },
        extra: this.extra(event.extra),
      };
      return this.leaks(scrubbed) ? null : scrubbed;
    } catch {
      return null;
    }
  }
}
