/**
 * A small, safe Markdown reader for the legal texts (V08). It produces data, never markup: raw HTML in a text stays
 * visible text, and what a link may lead to is decided by `linkTarget`. Supported: headings, paragraphs, bullet and
 * numbered lists, quotes, rules, tables, and bold, italic, code and links inside a line.
 */
export type Inline =
  | { kind: 'text' | 'strong' | 'em' | 'code'; text: string }
  | { kind: 'link'; text: string; href: string };

export type Block =
  | { kind: 'heading'; level: number; inline: Inline[] }
  | { kind: 'paragraph'; inline: Inline[] }
  | { kind: 'quote'; inline: Inline[] }
  | { kind: 'list'; ordered: boolean; items: Inline[][] }
  | { kind: 'table'; header: string[]; rows: string[][] }
  | { kind: 'rule' };

const INLINE = /\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

/** One line of text as pieces: plain, bold, italic, code, link. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push({ kind: 'text', text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ kind: 'strong', text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: 'em', text: m[2] });
    else if (m[3] !== undefined) out.push({ kind: 'code', text: m[3] });
    else out.push({ kind: 'link', text: m[4] ?? '', href: m[5] ?? '' });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s*>\s?(.*)$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

const isBlockStart = (line: string): boolean =>
  HEADING.test(line) ||
  BULLET.test(line) ||
  ORDERED.test(line) ||
  RULE.test(line) ||
  QUOTE.test(line) ||
  TABLE_ROW.test(line);

/** Where a run of lines that satisfy [take] ends, starting at [from]. */
function runEnd(lines: string[], from: number, take: (line: string) => boolean): number {
  let end = from;
  while (end < lines.length && take(lines[end] ?? '')) end += 1;
  return end;
}

function listFrom(lines: string[], at: number, pattern: RegExp): [Block, number] {
  const end = runEnd(lines, at, (l) => pattern.test(l));
  const items = lines.slice(at, end).map((l) => parseInline(pattern.exec(l)?.[1] ?? ''));
  return [{ kind: 'list', ordered: pattern === ORDERED, items }, end];
}

function tableFrom(lines: string[], at: number): [Block, number] {
  const end = runEnd(lines, at, (l) => TABLE_ROW.test(l));
  const rows = lines.slice(at, end);
  const [header, ...rest] = rows;
  const body = rest.filter((l) => !TABLE_RULE.test(l)).map(cells);
  return [{ kind: 'table', header: cells(header ?? ''), rows: body }, end];
}

function paragraphFrom(lines: string[], at: number): [Block, number] {
  const end = runEnd(lines, at + 1, (l) => l.trim() !== '' && !isBlockStart(l));
  const text = lines
    .slice(at, end)
    .map((l) => l.trim())
    .join(' ');
  return [{ kind: 'paragraph', inline: parseInline(text) }, end];
}

/** The block that starts at line [at] and the line after it. */
function blockAt(lines: string[], at: number): [Block, number] {
  const line = lines[at] ?? '';
  const heading = HEADING.exec(line);
  if (heading) {
    return [
      { kind: 'heading', level: heading[1]?.length ?? 1, inline: parseInline(heading[2] ?? '') },
      at + 1,
    ];
  }
  if (RULE.test(line)) return [{ kind: 'rule' }, at + 1];
  if (BULLET.test(line)) return listFrom(lines, at, BULLET);
  if (ORDERED.test(line)) return listFrom(lines, at, ORDERED);
  if (TABLE_ROW.test(line)) return tableFrom(lines, at);
  const quote = QUOTE.exec(line);
  if (quote) {
    const end = runEnd(lines, at, (l) => QUOTE.test(l));
    const text = lines
      .slice(at, end)
      .map((l) => QUOTE.exec(l)?.[1] ?? '')
      .join(' ');
    return [{ kind: 'quote', inline: parseInline(text) }, end];
  }
  return paragraphFrom(lines, at);
}

export function parseMarkdown(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let at = 0;
  while (at < lines.length) {
    if ((lines[at] ?? '').trim() === '') {
      at += 1;
      continue;
    }
    const [block, next] = blockAt(lines, at);
    blocks.push(block);
    at = next;
  }
  return blocks;
}
