// Detectors for the log audit (P04): what in a log line looks like personal or tax data. Pure functions, no I/O.
// A finding carries only the kind of pattern, never the matched text, so the report cannot leak what it looks for.

const EGN_WEIGHTS = [2, 4, 8, 5, 10, 9, 7, 3, 6];

/** Domains whose addresses are fine in a log: reserved or local test domains (RFC 2606 / 6761). */
export const DEFAULT_ALLOWED_DOMAINS = ['example.com', 'example.org', 'example.net', 'localhost'];
const ALLOWED_SUFFIXES = ['.test', '.localhost', '.invalid', '.example'];

function validEgnDate(value) {
  const yy = Number(value.slice(0, 2));
  const mm = Number(value.slice(2, 4));
  const dd = Number(value.slice(4, 6));
  let year;
  let month;
  if (mm >= 1 && mm <= 12) [year, month] = [1900 + yy, mm];
  else if (mm >= 21 && mm <= 32) [year, month] = [1800 + yy, mm - 20];
  else if (mm >= 41 && mm <= 52) [year, month] = [2000 + yy, mm - 40];
  else return false;
  const date = new Date(Date.UTC(year, month - 1, dd));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === dd;
}

/** Ten digits with a possible birth date and a correct check digit (a timestamp or id rarely passes both). */
export function isEgnLike(value) {
  if (!/^\d{10}$/.test(value) || !validEgnDate(value)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(value[i]) * EGN_WEIGHTS[i];
  const rem = sum % 11;
  return (rem === 10 ? 0 : rem) === Number(value[9]);
}

/** ISO 7064 mod 97-10 over the rearranged IBAN. */
export function isIbanLike(value) {
  const iban = value.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const digits = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of digits) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** A payment card number: known issuer prefix and length, Luhn. (Epoch milliseconds start with 1 and never match.) */
export function isCardLike(value) {
  const digits = value.replace(/[ -]/g, '');
  if (!/^\d{13,19}$/.test(digits)) return false;
  const issuer =
    (/^4/.test(digits) && [13, 16, 19].includes(digits.length)) ||
    (/^(5[1-5]|2(2[2-9]\d|[3-6]\d\d|7[01]\d|720))/.test(digits) && digits.length === 16) ||
    (/^3[47]/.test(digits) && digits.length === 15) ||
    (/^(6011|65|35)/.test(digits) && [16, 19].includes(digits.length));
  return Boolean(issuer) && luhn(digits);
}

export function isAllowedDomain(domain, allowed = DEFAULT_ALLOWED_DOMAINS) {
  const d = domain.toLowerCase().replace(/\.$/, '');
  return (
    allowed.some((a) => d === a || d.endsWith(`.${a}`)) ||
    ALLOWED_SUFFIXES.some((s) => d.endsWith(s))
  );
}

const EGN_RE = /(?<![\d.])\d{10}(?![\d])/g;
const IBAN_RE =
  /(?<![A-Za-z0-9])[A-Za-z]{2}\d{2}(?:[ ]?[A-Za-z0-9]{4}){2,7}(?:[ ]?[A-Za-z0-9]{1,3})?(?![A-Za-z0-9])/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
const CARD_RE =
  /(?<![\d.-])\d{4}(?:[ -]?\d{4}){2}(?:[ -]?\d{1,7})(?![\d])|(?<![\d.-])\d{13,19}(?![\d])/g;

// Record ids are not personal data, but a UUID's hex groups (with the next word) can pass the IBAN or card
// checksums by chance; they are blanked before the generic patterns run (markers still see the whole line).
const UUID_RE = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g;

// The random request ids of the BFF's logger ("reqId":"ev38krrrQ3vr1eZ754-mqA") are not personal data either, and by chance
// one of them looks like an IBAN (about one in 97 of them passes the checksum); the value of an id field is blanked.
const REQUEST_ID_RE =
  /("(?:reqId|requestId|req_id|traceId|spanId)"\s*:\s*")[A-Za-z0-9_-]{8,64}(")/g;

/** The forms in which a value can appear in a log line: as is, percent-decoded, JSON-unescaped. */
export function lineVariants(line) {
  const variants = [line];
  if (line.includes('%')) {
    try {
      variants.push(decodeURIComponent(line));
    } catch {
      /* not valid percent-encoding */
    }
  }
  if (line.includes('\\u')) {
    variants.push(
      line.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))),
    );
  }
  return variants;
}

/**
 * Kinds of generic patterns found in one line. Each kind is reported once per line.
 * @param {string} line
 * @param {{allowedDomains?: string[]}} [options]
 * @returns {string[]} kinds: egn, iban, email, card
 */
export function genericKinds(line, options = {}) {
  const kinds = new Set();
  for (const variant of lineVariants(line)) {
    const text = variant.replace(UUID_RE, ' ').replace(REQUEST_ID_RE, '$1$2');
    for (const m of text.matchAll(EGN_RE)) if (isEgnLike(m[0])) kinds.add('egn');
    for (const m of text.matchAll(IBAN_RE)) if (isIbanLike(m[0])) kinds.add('iban');
    for (const m of text.matchAll(EMAIL_RE)) {
      if (!isAllowedDomain(m[1], options.allowedDomains)) kinds.add('email');
    }
    for (const m of text.matchAll(CARD_RE)) if (isCardLike(m[0])) kinds.add('card');
  }
  return [...kinds];
}

/**
 * Markers of one run found in one line (by their label, never their value). Matching is case-insensitive and
 * also looks at the percent-decoded and JSON-unescaped forms of the line.
 * @param {string} line
 * @param {{label: string, value: string}[]} markers
 * @returns {string[]} labels
 */
export function markerLabels(line, markers) {
  if (markers.length === 0) return [];
  const texts = lineVariants(line).map((t) => t.toLowerCase());
  const found = new Set();
  for (const { label, value } of markers) {
    const needle = value.toLowerCase();
    if (needle && texts.some((t) => t.includes(needle))) found.add(label);
  }
  return [...found];
}

/**
 * Scans lines of one service.
 * @param {string} service
 * @param {Iterable<string>} lines
 * @returns {{service: string, line: number, kind: string}[]}
 */
export function scanLines(service, lines, markers = [], options = {}) {
  const findings = [];
  let n = 0;
  for (const line of lines) {
    n += 1;
    for (const label of markerLabels(line, markers)) {
      findings.push({ service, line: n, kind: `marker:${label}` });
    }
    for (const kind of genericKinds(line, options)) findings.push({ service, line: n, kind });
  }
  return findings;
}

/** Splits a combined log (`[service] text` per line, as dev-stack prints it) into lines per service, keeping numbers. */
export function splitCombined(text) {
  const byService = new Map();
  text.split(/\r?\n/).forEach((raw, index) => {
    const m = /^\[([a-z0-9-]+)\] ?(.*)$/.exec(raw);
    const service = m ? m[1] : 'unprefixed';
    if (!byService.has(service)) byService.set(service, []);
    byService.get(service).push({ line: index + 1, text: m ? m[2] : raw });
  });
  return byService;
}
