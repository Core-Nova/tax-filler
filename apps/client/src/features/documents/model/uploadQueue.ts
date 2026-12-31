/**
 * The upload queue (L07): one list for the whole app, so uploads go on while the person moves to
 * other screens. Each file is queued, uploading (with progress), done or failed; a transient
 * failure (no connection, 5xx, 429) is tried again after an exponential, jittered wait, any other
 * failure is final. The person can retry a failed file or cancel any file.
 *
 * Resume, honestly: the upload is one pre-signed PUT, which object storage cannot continue, so a
 * retry registers the file again and sends it from zero (the half-registered document is removed
 * by the service after an hour). What survives a reload is the queue's metadata (`uploadPersist`);
 * the bytes stay in `BlobHolder`, in memory, so a file whose bytes are gone is failed with
 * `file_gone` and the person chooses it again. The metadata (up to 20 rows with file names) is
 * larger than one phone keystore value (about 2 KB), so it is written in chunks (`ChunkedText`,
 * MB06); a queue saved in the older single-value form is still read.
 *
 * No React here: the hook in `hooks/useDropUpload.ts` reads it through `subscribe` / `getSnapshot`.
 */
import type { Api } from '../../../api/client';
import type { PickedFile } from '../../../documents/io';
import type { KeyValueStore } from '../../../platform/keyValueStore';
import { ChunkedText } from '../../questionnaire';
import { type DropItem, dropReducer, itemsFor } from './dropQueue';
import { codeOf } from './uploadErrors';
import { isRetryable, retryDelay, retryReason, UPLOAD_RETRY } from './uploadRetry';
import { QUEUE_KEY, parseQueue, serializeQueue } from './uploadPersist';

/** Sends one file; resolves when the service has the whole file. */
export type Uploader = (
  api: Api,
  caseId: string,
  file: PickedFile,
  job: UploadJob,
  onProgress: (percent: number) => void,
) => Promise<unknown>;

/**
 * What goes with one send: the signal that stops it and, for a file given to a document tile, its
 * type and the unreadable record it replaces.
 */
export interface UploadJob {
  signal: AbortSignal;
  docType?: string | undefined;
  replaceId?: string | undefined;
}

/** Where the bytes of waiting files are kept: memory only, never written to storage. */
export interface BlobHolder {
  get(id: number): PickedFile | undefined;
  set(id: number, file: PickedFile): void;
  delete(id: number): void;
}

export function createBlobHolder(): BlobHolder {
  const files = new Map<number, PickedFile>();
  return {
    get: (id) => files.get(id),
    set: (id, file) => void files.set(id, file),
    delete: (id) => void files.delete(id),
  };
}

export interface QueueOptions {
  store: KeyValueStore;
  blobs: BlobHolder;
  upload: Uploader;
  /** Files travelling at the same time. */
  parallel?: number;
  random?: () => number;
}

/** Where the files of one call to `add` belong: a tile of the documents page, or the drop area (none). */
export interface AddTarget {
  /** The tile's document type ('other' for "add something else"). */
  slot: string;
  replaceId?: string;
}

const NO_CASE = 'generic';

export class UploadQueue {
  private items: DropItem[] = [];
  private nextId = 1;
  private api: Api | undefined;
  private online: () => boolean = () => true;
  private readonly listeners = new Set<() => void>();
  private readonly idleListeners = new Set<() => void>();
  private readonly running = new Map<number, AbortController>();
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private finishedSomething = false;
  private saving: Promise<void> = Promise.resolve();
  private ready: Promise<void> = Promise.resolve();

  private readonly saved: ChunkedText;

  constructor(private readonly options: QueueOptions) {
    this.saved = new ChunkedText(options.store, QUEUE_KEY);
  }

  // ---- reading -------------------------------------------------------------------------------

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  readonly getSnapshot = (): DropItem[] => this.items;

  /** `listener` runs when the queue has gone quiet after at least one file went through. */
  onIdle(listener: () => void): () => void {
    this.idleListeners.add(listener);
    return () => void this.idleListeners.delete(listener);
  }

  // ---- commands ------------------------------------------------------------------------------

  /** The session the uploads are made with; the queue keeps it, so it outlives the screen. */
  attach(api: Api, online?: () => boolean): void {
    this.api = api;
    if (online) this.online = online;
    this.pump();
  }

  /** Reads the saved metadata: files whose bytes are still here carry on, the others are failed. */
  restore(): Promise<void> {
    this.ready = this.load();
    return this.ready;
  }

  async add(files: PickedFile[], caseId: string | undefined, target?: AddTarget): Promise<void> {
    await this.ready;
    if (files.length === 0) return;
    const rows = itemsFor(files, this.nextId).map((row, i) => {
      if (row.state === 'failed') return row;
      this.options.blobs.set(row.id, files[i] as PickedFile);
      const placed: DropItem = target
        ? {
            ...row,
            slot: target.slot,
            ...(target.replaceId ? { replaceId: target.replaceId } : {}),
          }
        : row;
      return caseId
        ? { ...placed, caseId }
        : { ...placed, state: 'failed' as const, code: NO_CASE };
    });
    this.nextId += files.length;
    this.apply({ type: 'add', items: rows });
    this.pump();
  }

  /** A failed file goes again from zero. */
  retry(id: number): void {
    const item = this.find(id);
    if (!item || item.state !== 'failed') return;
    if (!this.options.blobs.get(id)) return;
    this.apply({
      type: 'patch',
      id,
      change: { state: 'waiting', percent: 0, attempt: 0, code: undefined, reason: undefined },
    });
    this.pump();
  }

  /** Stops a file and takes it off the list. */
  cancel(id: number): void {
    this.running.get(id)?.abort();
    this.running.delete(id);
    this.stopTimer(id);
    this.options.blobs.delete(id);
    this.apply({ type: 'remove', id });
    this.pump();
  }

  /** Stops and takes off every file of one return (it was deleted). */
  async forgetCase(caseId: string): Promise<void> {
    await this.ready.catch(() => undefined);
    for (const item of this.items.filter((i) => i.caseId === caseId)) this.cancel(item.id);
    await this.saving;
  }

  /** Takes the finished and failed rows off the list. */
  clear(): void {
    for (const i of this.items)
      if (i.state === 'done' || i.state === 'failed') this.options.blobs.delete(i.id);
    this.apply({ type: 'clear' });
  }

  /**
   * Sign-out: stops every upload, drops the rows and their bytes and removes the saved metadata (file names stay
   * on no shared device).
   */
  async forget(): Promise<void> {
    await this.ready.catch(() => undefined);
    for (const controller of this.running.values()) controller.abort();
    this.running.clear();
    for (const id of [...this.timers.keys()]) this.stopTimer(id);
    for (const item of this.items) this.options.blobs.delete(item.id);
    this.items = [];
    for (const l of this.listeners) l();
    this.saving = this.saving.then(() => this.saved.clear()).catch(() => undefined);
    await this.saving;
  }

  // ---- inside --------------------------------------------------------------------------------

  private find(id: number): DropItem | undefined {
    return this.items.find((i) => i.id === id);
  }

  private apply(action: Parameters<typeof dropReducer>[1]): void {
    this.items = dropReducer(this.items, action);
    for (const l of this.listeners) l();
    if (action.type !== 'progress') this.save();
  }

  private save(): void {
    const text = serializeQueue(this.items);
    this.saving = this.saving.then(() => this.saved.write(text)).catch(() => undefined);
  }

  private async load(): Promise<void> {
    const saved = parseQueue(await this.saved.read());
    const restored = saved.map((item): DropItem => {
      const open = item.state === 'waiting' || item.state === 'uploading';
      if (!open) return item;
      return this.options.blobs.get(item.id)
        ? { ...item, state: 'waiting' }
        : { ...item, state: 'failed', code: 'file_gone' };
    });
    this.items = [...restored, ...this.items];
    this.nextId = Math.max(this.nextId, ...this.items.map((i) => i.id + 1));
    for (const l of this.listeners) l();
    this.pump();
  }

  private stopTimer(id: number): void {
    const timer = this.timers.get(id);
    if (timer !== undefined) clearTimeout(timer);
    this.timers.delete(id);
  }

  /** Starts waiting files while there is room. */
  private pump(): void {
    const room = this.options.parallel ?? 2;
    if (!this.api) return;
    for (const item of this.items) {
      if (this.running.size >= room) return;
      const ready =
        item.state === 'waiting' && !this.running.has(item.id) && !this.timers.has(item.id);
      if (ready) void this.start(item);
    }
  }

  private async start(item: DropItem): Promise<void> {
    const { id } = item;
    const file = this.options.blobs.get(id);
    if (!file || !item.caseId || !this.api) {
      this.apply({ type: 'state', id, state: 'failed', code: file ? NO_CASE : 'file_gone' });
      return;
    }
    if (!this.online()) {
      // no call is made while the platform says there is no connection; the file stays for "Try again"
      this.apply({ type: 'state', id, state: 'failed', code: 'network' });
      this.settle();
      return;
    }
    const control = new AbortController();
    this.running.set(id, control);
    this.apply({ type: 'state', id, state: 'uploading' });
    const meta = { docType: item.slot, replaceId: item.replaceId };
    try {
      await this.options.upload(
        this.api,
        item.caseId,
        file,
        { signal: control.signal, ...meta },
        (percent) => {
          if (this.running.get(id) === control) this.apply({ type: 'progress', id, percent });
        },
      );
      this.finish(id, control, { state: 'done' });
    } catch (e) {
      this.fail(item, control, e);
    }
  }

  private finish(id: number, control: AbortController, to: { state: 'done' }): void {
    if (this.running.get(id) !== control) return;
    this.running.delete(id);
    this.options.blobs.delete(id);
    this.finishedSomething = true;
    this.apply({ type: 'state', id, state: to.state });
    this.settle();
  }

  private fail(item: DropItem, control: AbortController, e: unknown): void {
    const { id } = item;
    if (this.running.get(id) !== control) return; // cancelled meanwhile
    this.running.delete(id);
    const attempt = (this.find(id)?.attempt ?? 0) + 1;
    if (isRetryable(e) && attempt <= UPLOAD_RETRY.maxRetries) {
      this.apply({
        type: 'patch',
        id,
        change: { state: 'waiting', percent: 0, attempt, reason: retryReason(e) },
      });
      this.timers.set(
        id,
        setTimeout(
          () => {
            this.timers.delete(id);
            this.pump();
          },
          retryDelay(attempt, this.options.random),
        ),
      );
    } else {
      this.apply({ type: 'state', id, state: 'failed', code: codeOf(e) });
    }
    this.settle();
    this.pump();
  }

  /** Tells the idle listeners once when nothing is left to do and something went through. */
  private settle(): void {
    const working = this.items.some((i) => i.state === 'waiting' || i.state === 'uploading');
    if (working || !this.finishedSomething) {
      this.pump();
      return;
    }
    this.finishedSomething = false;
    for (const l of this.idleListeners) l();
  }
}
