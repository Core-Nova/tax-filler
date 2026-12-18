// Exchange formats of scripts/i18n-exchange.mjs: XLIFF 1.2 (source en, target bg) and CSV.
// A row is { key, file, en, bg }. Placeholders such as {name} are protected as <ph> elements in XLIFF.

const PLACEHOLDER = /\{\w+\}/g;

/** The `{name}` placeholders of a text, in order of appearance. */
export function placeholdersOf(text) {
  return text.match(PLACEHOLDER) ?? [];
}

/** Escapes text for an XML element or attribute. */
export function xmlEscape(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decodes the five XML entities and numeric character references. */
export function xmlUnescape(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (whole, name) => {
    if (name.startsWith('#x')) return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith('#')) return String.fromCodePoint(parseInt(name.slice(1), 10));
    return name in ENTITIES ? ENTITIES[name] : whole;
  });
}

/** Text as XLIFF content: escaped, each placeholder wrapped in <ph id="n">. */
function withPlaceholders(text) {
  let n = 0;
  return text
    .split(/(\{\w+\})/)
    .map((part) => (/^\{\w+\}$/.test(part) ? `<ph id="${++n}">${part}</ph>` : xmlEscape(part)))
    .join('');
}

/** One <trans-unit>. */
function transUnit(row) {
  const holders = placeholdersOf(row.en);
  const note =
    holders.length > 0
      ? `\n        <note>placeholders: ${xmlEscape(holders.join(' '))}</note>`
      : '';
  const key = xmlEscape(row.key);
  return [
    `      <trans-unit id="${key}" resname="${key}" xml:space="preserve">`,
    `        <source xml:lang="en">${withPlaceholders(row.en)}</source>`,
    `        <target xml:lang="bg">${withPlaceholders(row.bg)}</target>${note}`,
    '      </trans-unit>',
  ].join('\n');
}

/** XLIFF 1.2 document with one <file original="..."> group per message file. */
export function writeXliff(rows) {
  const groups = new Map();
  for (const row of rows) groups.set(row.file, [...(groups.get(row.file) ?? []), row]);
  const files = [...groups].map(([file, list]) =>
    [
      `  <file original="${xmlEscape(file)}" source-language="en" target-language="bg" datatype="plaintext">`,
      '    <body>',
      list.map(transUnit).join('\n'),
      '    </body>',
      '  </file>',
    ].join('\n'),
  );
  const head =
    '<?xml version="1.0" encoding="UTF-8"?>\n<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">';
  return `${head}\n${files.join('\n')}\n</xliff>\n`;
}

/** Content of one element in a trans-unit, placeholders unwrapped; `markup` is true when other tags remain. */
function elementText(unit, name) {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(unit);
  if (!m) return null;
  const flat = m[1].replace(/<ph(?:\s[^>]*)?>([\s\S]*?)<\/ph>/g, '$1');
  return { text: xmlUnescape(flat), markup: /<[^>]*>/.test(flat) };
}

/** Rows of an XLIFF document written by writeXliff (possibly edited): { key, file, en, bg, markup }. */
export function parseXliff(xml) {
  const rows = [];
  for (const group of xml.matchAll(/<file\s([^>]*)>([\s\S]*?)<\/file>/g)) {
    const file = xmlUnescape(/original="([^"]*)"/.exec(group[1])?.[1] ?? '');
    for (const unit of group[2].matchAll(/<trans-unit\s([^>]*)>([\s\S]*?)<\/trans-unit>/g)) {
      const key = /resname="([^"]*)"/.exec(unit[1]) ?? /id="([^"]*)"/.exec(unit[1]);
      const source = elementText(unit[2], 'source');
      const target = elementText(unit[2], 'target');
      rows.push({
        key: key ? xmlUnescape(key[1]) : '',
        file,
        en: source?.text ?? '',
        bg: target?.text ?? '',
        markup: Boolean(source?.markup || target?.markup),
      });
    }
  }
  return rows;
}

/** One CSV field: quoted when it holds a comma, quote, CR or LF. */
export function csvField(text) {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const CSV_HEADER = ['key', 'file', 'en', 'bg', 'placeholders'];
const BOM = String.fromCharCode(0xfeff);

/** CSV with a byte order mark (spreadsheets then read UTF-8) and LF line ends. */
export function writeCsv(rows) {
  const lines = rows.map((r) =>
    [r.key, r.file, r.en, r.bg, placeholdersOf(r.en).join(' ')].map(csvField).join(','),
  );
  return `${BOM}${[CSV_HEADER.join(','), ...lines].join('\n')}\n`;
}

/** Splits CSV text into records of fields (RFC 4180: quotes, doubled quotes, line breaks inside quotes). */
export function parseCsvRecords(text) {
  const records = [];
  let record = [];
  let field = '';
  let quoted = false;
  const src = text.startsWith(BOM) ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted && c === '"' && src[i + 1] === '"') {
      field += '"';
      i++;
    } else if (quoted && c === '"') quoted = false;
    else if (quoted) field += c;
    else if (c === '"') quoted = true;
    else if (c === ',') {
      record.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      records.push([...record, field]);
      record = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || record.length > 0) records.push([...record, field]);
  return records;
}

/** The value of a named column in a CSV record, or ''. */
function column(header, record, name) {
  const at = header.indexOf(name);
  return at < 0 ? '' : (record[at] ?? '');
}

/** Rows of a CSV written by writeCsv (possibly edited); columns are found by header name. */
export function parseCsv(text) {
  const [header, ...records] = parseCsvRecords(text).filter(
    (r) => !(r.length === 1 && r[0] === ''),
  );
  if (!header) return [];
  if (!header.includes('key') || !header.includes('bg'))
    throw new Error('CSV needs the columns key and bg');
  return records.map((r) => ({
    key: column(header, r, 'key'),
    file: column(header, r, 'file'),
    en: column(header, r, 'en'),
    bg: column(header, r, 'bg'),
    markup: false,
  }));
}
