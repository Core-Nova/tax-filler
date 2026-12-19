import type { KeyValueStore } from '../../../platform/keyValueStore';

/**
 * One text value kept in a `KeyValueStore` whose values are small (expo-secure-store allows about 2 KB per
 * value on some platforms). The text is cut into chunks measured in UTF-8 bytes, written under indexed keys
 * and described by a small manifest. Layout under the base key `K`:
 *
 * - `K.manifest`: JSON with the current generation (`cur`), the one before it (`prev`), generations waiting
 *   to be deleted (`junk`) and the one being written (`pending`).
 * - `K.g<gen>.c<index>`: the chunks of one generation.
 * - `K`: the old single-key format. It is read when no manifest exists (migration) and removed by the first
 *   write or clear after that.
 *
 * Writing is crash-safe because the manifest is a single value that is switched only after every chunk of
 * the new generation is stored: a crash at any step leaves the old or the new text readable, never a mix.
 * Reading checks count, byte length and checksum; if the newest generation fails, the previous one is used.
 * Nothing in here logs; the only report is the optional `onDiagnostic` code, which never carries content.
 */
export const DEFAULT_CHUNK_BYTES = 1400;

export type ChunkDiagnostic = 'manifest_unreadable' | 'generation_fallback' | 'store_unreadable';

export interface ChunkedOptions {
  /** Largest chunk in UTF-8 bytes of the text (the platform store may add encoding overhead on top). */
  maxChunkBytes?: number;
  onDiagnostic?: (code: ChunkDiagnostic) => void;
}

interface Gen {
  /** Generation number. */
  g: number;
  /** Number of chunks. */
  n: number;
  /** Total UTF-8 bytes. */
  b: number;
  /** Checksum of the whole text. */
  s: string;
}

interface Manifest {
  v: 1;
  cur?: Gen;
  prev?: Gen;
  junk: Gen[];
  pending?: Gen;
}

function utf8Length(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  return codePoint < 0x10000 ? 3 : 4;
}

/** Size of a text in UTF-8 bytes (Cyrillic letters are 2, most emoji 4). */
export function byteLength(text: string): number {
  let bytes = 0;
  for (const ch of text) bytes += utf8Length(ch.codePointAt(0) ?? 0);
  return bytes;
}

/** Cuts a text into pieces of at most `maxBytes` UTF-8 bytes without splitting a character. */
export function splitByBytes(text: string, maxBytes: number): string[] {
  const chunks: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of text) {
    const width = utf8Length(ch.codePointAt(0) ?? 0);
    if (size + width > maxBytes) {
      chunks.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += width;
  }
  if (current !== '') chunks.push(current);
  return chunks;
}

/** FNV-1a over the UTF-16 units: a cheap check against damage, not a security measure. */
export function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  return (h >>> 0).toString(16);
}

function isGen(x: unknown): x is Gen {
  const o = x as Partial<Gen> | null;
  return (
    typeof o === 'object' &&
    o !== null &&
    Number.isInteger(o.g) &&
    Number.isInteger(o.n) &&
    (o.n as number) >= 0 &&
    typeof o.b === 'number' &&
    typeof o.s === 'string'
  );
}

function parseManifest(raw: string): Manifest | null {
  try {
    const m = JSON.parse(raw) as Partial<Manifest> | null;
    if (typeof m !== 'object' || m === null || m.v !== 1) return null;
    const junk = Array.isArray(m.junk) ? m.junk : [];
    const gens = [m.cur, m.prev, m.pending, ...junk].filter((x) => x !== undefined);
    if (!gens.every(isGen)) return null;
    return { v: 1, cur: m.cur, prev: m.prev, junk, pending: m.pending };
  } catch {
    return null;
  }
}

const present = (gens: (Gen | undefined)[]): Gen[] => gens.filter((g): g is Gen => g !== undefined);

export class ChunkedText {
  private readonly maxChunkBytes: number;
  private readonly report: (code: ChunkDiagnostic) => void;

  constructor(
    private readonly store: KeyValueStore,
    private readonly baseKey: string,
    options: ChunkedOptions = {},
  ) {
    this.maxChunkBytes = options.maxChunkBytes ?? DEFAULT_CHUNK_BYTES;
    this.report = options.onDiagnostic ?? (() => undefined);
  }

  private get manifestKey(): string {
    return `${this.baseKey}.manifest`;
  }

  private chunkKey(gen: Gen, index: number): string {
    return `${this.baseKey}.g${gen.g}.c${index}`;
  }

  /** The stored text, or null when there is none or nothing is readable (reported once, never thrown). */
  async read(): Promise<string | null> {
    try {
      const raw = await this.store.get(this.manifestKey);
      if (raw === null) return await this.store.get(this.baseKey); // old single-key format
      const manifest = parseManifest(raw);
      if (!manifest) {
        this.report('manifest_unreadable');
        return null;
      }
      return await this.readGenerations(manifest);
    } catch {
      this.report('store_unreadable');
      return null;
    }
  }

  /** Replaces the stored text; an empty text is the same as `clear`. */
  async write(text: string): Promise<void> {
    if (text === '') return this.clear();
    const old = await this.loadManifest();
    await this.deleteGens([...old.junk, ...present([old.pending])]);
    const next = this.describe(text, nextGeneration(old));
    await this.putManifest({ v: 1, cur: old.cur, prev: old.prev, junk: [], pending: next });
    const chunks = splitByBytes(text, this.maxChunkBytes);
    for (let i = 0; i < chunks.length; i++)
      await this.store.set(this.chunkKey(next, i), chunks[i]!);
    const retired = present([old.prev]);
    await this.putManifest({ v: 1, cur: next, prev: old.cur, junk: retired });
    await this.deleteGens(retired);
    await this.store.remove(this.baseKey);
    await this.putManifest({ v: 1, cur: next, prev: old.cur, junk: [] });
  }

  /** Removes everything this value ever stored, including the old format and stale chunks. */
  async clear(): Promise<void> {
    const old = await this.loadManifest();
    const all = present([old.cur, old.prev, old.pending, ...old.junk]);
    if (all.length > 0) await this.putManifest({ v: 1, junk: all });
    await this.deleteGens(all);
    await this.store.remove(this.manifestKey);
    await this.store.remove(this.baseKey);
  }

  private describe(text: string, g: number): Gen {
    return {
      g,
      n: splitByBytes(text, this.maxChunkBytes).length,
      b: byteLength(text),
      s: checksum(text),
    };
  }

  private async loadManifest(): Promise<Manifest> {
    const raw = await this.store.get(this.manifestKey);
    return (raw === null ? null : parseManifest(raw)) ?? { v: 1, junk: [] };
  }

  private putManifest(manifest: Manifest): Promise<void> {
    return this.store.set(this.manifestKey, JSON.stringify(manifest));
  }

  private async deleteGens(gens: Gen[]): Promise<void> {
    for (const gen of gens) {
      for (let i = 0; i < gen.n; i++) await this.store.remove(this.chunkKey(gen, i));
    }
  }

  private async readGenerations(manifest: Manifest): Promise<string | null> {
    const candidates = present([manifest.cur, manifest.prev]);
    for (let i = 0; i < candidates.length; i++) {
      const text = await this.readGen(candidates[i]!);
      if (text === null) continue;
      if (i > 0) this.report('generation_fallback');
      return text;
    }
    if (candidates.length > 0) this.report('store_unreadable');
    return null;
  }

  /** The text of one generation, or null unless count, byte length and checksum all match. */
  private async readGen(gen: Gen): Promise<string | null> {
    let text = '';
    for (let i = 0; i < gen.n; i++) {
      const part = await this.store.get(this.chunkKey(gen, i));
      if (part === null) return null;
      text += part;
    }
    return byteLength(text) === gen.b && checksum(text) === gen.s ? text : null;
  }
}

function nextGeneration(m: Manifest): number {
  return Math.max(0, ...present([m.cur, m.prev, m.pending, ...m.junk]).map((g) => g.g)) + 1;
}
