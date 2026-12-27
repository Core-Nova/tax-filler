/** Pure documents logic: no React, no I/O, so it is fully unit-tested. */
import { fromStoredValue, localText, toAnswerValue } from '../interview/logic';
import type { LocalText, Question } from '../interview/types';
import { OTHER, placeOf, placedState } from './placement';
import type {
  DocItem,
  Proposal,
  ProposalField,
  ProposalWarning,
  RequiredDoc,
  TileState,
} from './types';

/** Below this the field starts empty and the user must type it (contract section 3). */
export const CONFIDENCE_THRESHOLD = 0.9;
export const POLL_INTERVAL_MS = 2000;
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;

// ---- tiles ---------------------------------------------------------------------------------

/** A tile in queued or reading for longer than this is "taking longer than usual". */
export const SLOW_AFTER_MS = 3 * 60 * 1000;

export interface TileContext {
  /** Upload progress (0 to 100) for a type whose file is on its way, before the server knows it. */
  uploading?: Readonly<Record<string, number>>;
  /** Now, in epoch ms; without it nothing counts as slow. */
  now?: number;
  /** When this client first saw a document waiting on the server (epoch ms), by document id. */
  firstSeen?: Readonly<Record<string, number>>;
  /** When the user last pressed "Try again" for a document (epoch ms), by document id. */
  retriedAt?: Readonly<Record<string, number>>;
  /** Types the return takes nothing from (TX21), for documents the scan could not name. */
  onlyKept?: ReadonlySet<string>;
  /** The name of a type that has no tile (from the registry of document types). */
  titleOf?: (docType: string) => LocalText | null;
}

/** Keeps `firstSeen` to the documents that are still waiting on the server. */
export function trackFirstSeen(
  firstSeen: Record<string, number>,
  docs: readonly Pick<DocItem, 'documentId' | 'status'>[],
  now: number,
): void {
  const waiting = new Set<string>();
  for (const d of docs) {
    if (d.status !== 'queued' && d.status !== 'reading') continue;
    waiting.add(d.documentId);
    if (firstSeen[d.documentId] === undefined) firstSeen[d.documentId] = now;
  }
  for (const id of Object.keys(firstSeen)) if (!waiting.has(id)) delete firstSeen[id];
}

/** Queued or reading for more than three minutes (server `updatedAt`, else when we first saw it). */
export function isSlow(doc: DocItem, ctx: TileContext): boolean {
  if (doc.status !== 'queued' && doc.status !== 'reading') return false;
  if (ctx.now === undefined) return false;
  const updated = doc.updatedAt ? Date.parse(doc.updatedAt) : Number.NaN;
  const since = Number.isFinite(updated) ? updated : ctx.firstSeen?.[doc.documentId];
  if (since === undefined) return false;
  const start = Math.max(since, ctx.retriedAt?.[doc.documentId] ?? 0);
  return ctx.now - start > SLOW_AFTER_MS;
}

/** The tile state for a stored document. */
export function tileStateOf(doc: DocItem, ctx: TileContext = {}): TileState {
  if (doc.typed) return 'manual';
  switch (doc.status) {
    case 'awaiting_upload':
    case 'uploaded':
      return 'uploading';
    case 'queued':
    case 'reading':
      return isSlow(doc, ctx) ? 'slow' : 'reading';
    case 'done':
    case 'needs_review':
      return doc.confirmed ? 'done' : 'check';
    default:
      // unknown, failed, rejected, and anything this version does not know
      return 'failed';
  }
}

/** Polling goes on while the server may still change a document by itself. */
export function shouldPoll(docs: readonly Pick<DocItem, 'status'>[]): boolean {
  return docs.some(
    (d) => d.status === 'queued' || d.status === 'reading' || d.status === 'uploaded',
  );
}

export interface Tile {
  /** Stable React key and test id. */
  key: string;
  docType: string;
  title: LocalText | null;
  required: boolean;
  state: TileState;
  /** Upload progress, only when the state is `uploading` and we are sending the file. */
  percent?: number;
  doc?: DocItem;
  /** "2 of 3" for a type that is needed more than once. */
  slot?: { index: number; of: number };
  /** More documents of this type may be added: the tile gets Edit and Remove. */
  repeatable?: boolean;
  /** The short name the server read or the person typed (employer, recipient, property). */
  label?: string;
  /** The type the scan read, when it is not the tile's. */
  readType?: string;
  section: 'required' | 'optional' | 'extra';
}

/** The parts of a tile that come from its document. */
function documentPart(doc: DocItem, ctx: TileContext): Pick<Tile, 'doc' | 'state' | 'readType'> {
  const place = placeOf(doc);
  return {
    doc,
    state: placedState(tileStateOf(doc, ctx), doc, place, ctx.onlyKept),
    ...(place.readType ? { readType: place.readType } : {}),
  };
}

/** The tile of a document the return has no tile for; it stays under the type it was added or recognised as. */
function extraTile(doc: DocItem, ctx: TileContext): Tile {
  const docType = placeOf(doc).docType ?? OTHER;
  return {
    key: doc.documentId,
    docType,
    title: ctx.titleOf?.(docType) ?? null,
    required: false,
    section: 'extra',
    ...documentPart(doc, ctx),
  };
}

function byCreated(a: DocItem, b: DocItem): number {
  return (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
}

/**
 * Required tiles first, then optional, then documents the user added that match no listed type.
 * A type with `count` 2 gets two tiles; stored documents fill them oldest first. The catch-all
 * `other` type has no placeholder: its documents show up under "added by you".
 */
export function buildTiles(
  required: readonly RequiredDoc[],
  documents: readonly DocItem[],
  ctx: TileContext = {},
): Tile[] {
  const listed = new Set(required.map((r) => r.docType));
  const pool = new Map<string, DocItem[]>();
  const extras: DocItem[] = [];
  for (const d of [...documents].sort(byCreated)) {
    const kind = placeOf(d).docType;
    if (kind && listed.has(kind) && kind !== OTHER) {
      pool.set(kind, [...(pool.get(kind) ?? []), d]);
    } else {
      extras.push(d);
    }
  }

  const tiles: Tile[] = [];
  const uploading = { ...(ctx.uploading ?? {}) };

  for (const r of required) {
    if (r.docType === 'other') continue;
    const docs = pool.get(r.docType) ?? [];
    const slots = Math.max(r.count ?? 1, docs.length, 1);
    for (let i = 0; i < slots; i += 1) {
      const doc = docs[i];
      const base = {
        key: `${r.docType}:${i}`,
        docType: r.docType,
        title: r.title,
        required: r.required,
        section: r.required ? ('required' as const) : ('optional' as const),
        ...(slots > 1 ? { slot: { index: i + 1, of: slots } } : {}),
        ...(r.repeatable ? { repeatable: true } : {}),
      };
      if (doc) {
        tiles.push({
          ...base,
          ...documentPart(doc, ctx),
          ...(doc.label ? { label: doc.label } : {}),
        });
      } else if (uploading[r.docType] !== undefined) {
        tiles.push({ ...base, state: 'uploading', percent: uploading[r.docType]! });
        delete uploading[r.docType];
      } else {
        tiles.push({ ...base, state: r.required ? 'needed' : 'optional' });
      }
    }
  }

  // required before optional, keeping the engine's order inside each group
  tiles.sort((a, b) => Number(b.required) - Number(a.required));

  // uploads of types without a placeholder (the "Add something else" ones)
  for (const [docType, percent] of Object.entries(uploading)) {
    tiles.push({
      key: `${docType}:upload`,
      docType,
      title: ctx.titleOf?.(docType) ?? null,
      required: false,
      section: 'extra',
      state: 'uploading',
      percent,
    });
  }
  tiles.push(...extras.map((d) => extraTile(d, ctx)));
  return tiles;
}

/** What the screen reader and the visible tile say for the state, including a percentage. */
export function stateWords(tile: Pick<Tile, 'state' | 'percent'>, word: string): string {
  return tile.state === 'uploading' && tile.percent !== undefined
    ? `${word} ${Math.round(tile.percent)}%`
    : word;
}

/** The title shown on a tile; documents of unknown type use a generic name. */
export function tileTitle(tile: Pick<Tile, 'title'>, lang: 'bg' | 'en', fallback: string): string {
  return tile.title ? localText(tile.title, lang) || fallback : fallback;
}

/**
 * The name shown on a tile. A document with a label reads "Employer certificate 1: Acme" (or
 * "Donation: Red Cross" when the type has one slot); without one, "Employer certificate (1/2)".
 */
export function tileDisplayTitle(base: string, tile: Pick<Tile, 'slot' | 'label'>): string {
  if (tile.label)
    return tile.slot ? `${base} ${tile.slot.index}: ${tile.label}` : `${base}: ${tile.label}`;
  return tile.slot ? `${base} (${tile.slot.index}/${tile.slot.of})` : base;
}

/**
 * The repeatable types that need an "Add another" button: every tile of the type already holds a
 * document (or an upload on its way), so there is no empty slot left to tap. Types that still have
 * an empty tile are added to through that tile.
 */
export function addAnotherTypes(
  required: readonly RequiredDoc[],
  tiles: readonly Tile[],
): RequiredDoc[] {
  return required.filter(
    (r) =>
      r.repeatable === true &&
      r.docType !== 'other' &&
      !tiles.some(
        (t) =>
          t.docType === r.docType &&
          t.section !== 'extra' &&
          (t.state === 'needed' || t.state === 'optional'),
      ),
  );
}

/** What else can be done with a document of a repeatable type besides tapping it. */
export type TileMore = 'edit' | 'changeType' | 'remove';

/** A document whose values are not stored yet may still be filed under another type (the server refuses the others). */
const MAY_CHANGE_TYPE: readonly TileState[] = ['check', 'failed', 'kept', 'type'];

/**
 * Change type: a document beside the return, when the types are known (`canChoose`). Edit (the values typed by hand, opened in the same form) and Remove. A scanned document is
 * edited on its own check screen (the main tap), so only a typed one gets Edit here; anything
 * the server is still working on cannot be removed.
 */
export function tileMore(
  tile: Pick<Tile, 'repeatable' | 'doc' | 'state'> & Partial<Pick<Tile, 'section'>>,
  canChoose = false,
): TileMore[] {
  const extra = tile.section === 'extra';
  if (!(tile.repeatable || extra) || !tile.doc) return [];
  if (tile.state === 'uploading' || tile.state === 'reading' || tile.state === 'slow') return [];
  if (tile.state === 'manual') return ['edit', 'remove'];
  return extra && canChoose && MAY_CHANGE_TYPE.includes(tile.state)
    ? ['changeType', 'remove']
    : ['remove'];
}

/** What tapping a tile does. Tiles that wait for the server do nothing. */
export type TileAction = 'capture' | 'check' | 'type' | 'retry' | 'none';

export function tileAction(state: TileState): TileAction {
  if (state === 'needed' || state === 'optional' || state === 'failed') return 'capture';
  if (state === 'slow') return 'retry';
  if (state === 'check' || state === 'type') return state;
  return 'none';
}

// ---- upload --------------------------------------------------------------------------------

/** Error code for a file the server would refuse, so the user hears it before the upload. */
export function fileProblem(file: { type: string; size: number }): string | null {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) return 'unsupported_content_type';
  if (file.size <= 0) return 'unreadable_file';
  if (file.size > MAX_UPLOAD_BYTES) return 'file_too_large';
  return null;
}

// ---- page image and boxes ------------------------------------------------------------------

export interface PixelBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Turns a box relative to the page image (x0, y0, x1, y1 in 0..1) into pixels of the image as
 * shown. Values outside the page are clamped; a box that is not usable gives null.
 */
export function bboxToPixels(
  bbox: readonly number[] | null | undefined,
  width: number,
  height: number,
): PixelBox | null {
  if (!bbox || bbox.length !== 4 || !(width > 0) || !(height > 0)) return null;
  if (!bbox.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const x0 = clamp(Math.min(bbox[0]!, bbox[2]!));
  const x1 = clamp(Math.max(bbox[0]!, bbox[2]!));
  const y0 = clamp(Math.min(bbox[1]!, bbox[3]!));
  const y1 = clamp(Math.max(bbox[1]!, bbox[3]!));
  if (x1 - x0 === 0 || y1 - y0 === 0) return null;
  return {
    left: x0 * width,
    top: y0 * height,
    width: (x1 - x0) * width,
    height: (y1 - y0) * height,
  };
}

// ---- check values --------------------------------------------------------------------------

/** A field the scanner is not sure about: shown empty, with the amber hint. */
export function isUncertain(field: Pick<ProposalField, 'confidence' | 'value'>): boolean {
  return !(field.confidence >= CONFIDENCE_THRESHOLD) || field.value === null;
}

/** Fills {name} placeholders of a message. */
export function fill(template: string, vars: Record<string, string | number | undefined>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m));
}

/** Alt text of a page image: the document title and the page number (one-based). */
export function pageAlt(template: string, title: string, page: number): string {
  return fill(template, { title, n: page + 1 });
}

/** A field with a fixed list of options is answered by picking one. */
export function isChoice(field: Pick<ProposalField, 'type'>): boolean {
  return (field.type ?? '').toLowerCase() === 'choice';
}

/** Yes/no fields are answered with two buttons instead of an input. */
export function isCheckbox(field: Pick<ProposalField, 'type'>): boolean {
  return (field.type ?? '').toLowerCase() === 'checkbox';
}

/** The year-mismatch warning of a proposal, if it has one. */
export function yearMismatch(
  proposal: Pick<Proposal, 'warnings'> | null | undefined,
): ProposalWarning | undefined {
  return proposal?.warnings?.find((w) => w.code === 'year_mismatch');
}

/** "Looks right" needs every field filled and, with a warning, the extra "use it anyway" tap. */
export function canConfirm(
  proposal: Pick<Proposal, 'fields' | 'warnings'>,
  inputs: Readonly<Record<string, string>>,
  overridden: boolean,
): boolean {
  return allFilled(proposal.fields, inputs) && (!yearMismatch(proposal) || overridden);
}

const MONEY_TYPES = new Set(['money', 'amount', 'currency']);

/** The question type the interview logic uses to read and write this kind of value. */
function questionTypeFor(fieldType: string | undefined): string {
  const t = (fieldType ?? '').toLowerCase();
  if (MONEY_TYPES.has(t)) return 'MONEY';
  if (t === 'percent') return 'PERCENT';
  if (t === 'number' || t === 'integer') return 'NUMBER';
  return 'TEXT';
}

function pseudoQuestion(field: Pick<ProposalField, 'key' | 'type'>): Question {
  return {
    key: field.key,
    block: 'documents',
    type: questionTypeFor(field.type),
    text: { bg: '', en: '' },
  };
}

function isDateType(fieldType: string | undefined): boolean {
  return (fieldType ?? '').toLowerCase() === 'date';
}

/** "31.12.2026", "31/12/2026" and "2026-12-31" all become "2026-12-31"; anything else is null. */
export function parseDateText(raw: string): string | null {
  const text = raw.trim();
  let y: string | undefined;
  let m: string | undefined;
  let d: string | undefined;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const local = /^(\d{1,2})[./ -](\d{1,2})[./ -](\d{4})$/.exec(text);
  if (iso) [, y, m, d] = iso;
  else if (local) [, d, m, y] = local;
  if (!y || !m || !d) return null;
  const day = Number(d);
  const month = Number(m);
  const year = Number(y);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > last) return null;
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** What goes in the input at the start: empty for uncertain fields, else the value as the user writes it. */
export function initialInputs(
  fields: readonly ProposalField[],
  lang: 'bg' | 'en',
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    if (isUncertain(f) || f.value === null) {
      out[f.key] = '';
    } else if (isCheckbox(f)) {
      out[f.key] = f.value === true || f.value === 'true' ? 'true' : 'false';
    } else if (isDateType(f.type)) {
      out[f.key] = String(f.value);
    } else {
      const raw = fromStoredValue(pseudoQuestion(f), String(f.value), lang);
      out[f.key] = typeof raw === 'string' ? raw : '';
    }
  }
  return out;
}

/** A field the person may leave empty: the contract says `required: false` (a missing flag counts as required). */
function isOptionalField(f: Pick<ProposalField, 'required'>): boolean {
  return f.required === false;
}

/** "Looks right" is enabled only when every required field has something in it; optional ones may stay empty. */
export function allFilled(
  fields: readonly Pick<ProposalField, 'key' | 'required'>[],
  inputs: Readonly<Record<string, string>>,
): boolean {
  return (
    fields.length > 0 &&
    fields.every((f) => isOptionalField(f) || (inputs[f.key] ?? '').trim() !== '')
  );
}

/** The fields that go to confirm: every field except an optional one left empty. */
export function fieldsToConfirm<T extends Pick<ProposalField, 'key' | 'required'>>(
  fields: readonly T[],
  inputs: Readonly<Record<string, string>>,
): T[] {
  return fields.filter((f) => !isOptionalField(f) || (inputs[f.key] ?? '').trim() !== '');
}

export type FieldValue = string | number | boolean;
export type ConfirmResult =
  { ok: { fields: Record<string, FieldValue> } } | { errors: Record<string, string> };

/** The body for confirm: values in the machine format, or the error code per field. */
export function buildConfirmPayload(
  fields: readonly Pick<ProposalField, 'key' | 'type' | 'options'>[],
  inputs: Readonly<Record<string, string>>,
): ConfirmResult {
  const values: Record<string, FieldValue> = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const raw = inputs[f.key] ?? '';
    if (isCheckbox(f)) {
      if (raw === 'true' || raw === 'false') values[f.key] = raw === 'true';
      else errors[f.key] = 'required';
      continue;
    }
    if (isChoice(f)) {
      if (raw === '') errors[f.key] = 'required';
      else if (f.options && !f.options.some((o) => o.value === raw))
        errors[f.key] = 'not_an_option';
      else values[f.key] = raw;
      continue;
    }
    if (isDateType(f.type)) {
      const iso = parseDateText(raw);
      if (iso) values[f.key] = iso;
      else errors[f.key] = raw.trim() === '' ? 'required' : 'not_a_date';
      continue;
    }
    const converted = toAnswerValue(pseudoQuestion(f), raw);
    if ('error' in converted) {
      errors[f.key] = converted.error;
    } else if (Array.isArray(converted.ok)) {
      errors[f.key] = 'not_text';
    } else {
      values[f.key] = converted.ok;
    }
  }
  return Object.keys(errors).length > 0 ? { errors } : { ok: { fields: values } };
}

/** Typed-by-hand values: only the fields that were filled in, same conversion as confirm. */
export function buildManualPayload(
  docType: string,
  fields: readonly Pick<ProposalField, 'key' | 'type' | 'options' | 'required'>[],
  inputs: Readonly<Record<string, string>>,
):
  | { ok: { docType: string; fields: Record<string, FieldValue> } }
  | { errors: Record<string, string> } {
  const filled = fields.filter((f) => (inputs[f.key] ?? '').trim() !== '');
  if (filled.length === 0) {
    return { errors: Object.fromEntries(fields.map((f) => [f.key, 'required'])) };
  }
  // a field the document type marks as required must be there before the server is asked
  const gaps = fields.filter((f) => f.required === true && !filled.includes(f));
  const res = buildConfirmPayload(filled, inputs);
  if (gaps.length === 0) return 'errors' in res ? res : { ok: { docType, fields: res.ok.fields } };
  const errors = 'errors' in res ? res.errors : {};
  return { errors: { ...errors, ...Object.fromEntries(gaps.map((f) => [f.key, 'required'])) } };
}

function asFieldValue(v: string | number | boolean | null | undefined): string | boolean | null {
  if (v === undefined || v === null) return null;
  return typeof v === 'number' ? String(v) : v;
}

/** The inputs of the typing form for a document that is edited: its stored values as the person writes them. */
export function inputsFromValues(
  fields: readonly ProposalField[],
  values: Readonly<Record<string, string | number | boolean | null>>,
  lang: 'bg' | 'en',
): Record<string, string> {
  return initialInputs(
    fields.map((f) => ({ ...f, value: asFieldValue(values[f.key]), confidence: 1 })),
    lang,
  );
}

/** Free-text note used when a type has no labelled fields. */
export const NOTE_FIELD: ProposalField = { key: 'note', type: 'text', value: null, confidence: 0 };

/** Key of the page to show for the field, falling back to the first page. */
export function pageOf(field: Pick<ProposalField, 'page'> | undefined): number {
  const p = field?.page;
  return typeof p === 'number' && Number.isInteger(p) && p >= 0 ? p : 0;
}

/** A v4 uuid for a document typed by hand without any upload. */
export function newDocumentId(random: () => number = Math.random): string {
  const c = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(random() * 16);
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
