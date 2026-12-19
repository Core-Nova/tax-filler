/**
 * The parts of the documents flow that touch the platform: picking a file and sending it to
 * object storage. Kept apart from logic.ts so that stays pure.
 */
import { Platform } from 'react-native';
import type { CreateDocument } from '@taxfiller/api-types';
import type { Api } from '../api/client';
import type { UploadTicket } from './types';

/** What the picker hands back; on the web it is a real `File`. */
export interface PickedFile {
  name: string;
  type: string;
  size: number;
  blob: Blob;
}

export const canPickFiles = Platform.OS === 'web';

/** A phone or tablet browser: the "Take a photo" option makes sense there. */
export function isMobileWeb(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

function asPicked(f: File): PickedFile {
  return { name: f.name, type: f.type, size: f.size, blob: f };
}

function finishChoosing(
  input: HTMLInputElement,
  resolve: (files: PickedFile[]) => void,
  files: PickedFile[],
): void {
  input.remove();
  resolve(files);
}

/** Opens a hidden file input and resolves with what was chosen (nothing when cancelled). */
function chooseFiles(options: { capture?: boolean; multiple?: boolean }): Promise<PickedFile[]> {
  if (Platform.OS !== 'web') return Promise.resolve([]);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,image/jpeg,image/png';
    input.multiple = options.multiple === true;
    if (options.capture) input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    input.addEventListener('change', () =>
      finishChoosing(input, resolve, Array.from(input.files ?? []).map(asPicked)),
    );
    input.addEventListener('cancel', () => finishChoosing(input, resolve, []));
    document.body.appendChild(input);
    input.click();
  });
}

/**
 * Opens the browser's file chooser. Resolves with null when the user cancels. Must be called
 * from a tap handler, or the browser blocks the chooser.
 */
export async function pickFile(options: { capture?: boolean } = {}): Promise<PickedFile | null> {
  return (await chooseFiles(options))[0] ?? null;
}

/** The same chooser for several files at once (the drop area's "choose from your computer"). */
export function pickFiles(): Promise<PickedFile[]> {
  return chooseFiles({ multiple: true });
}

/** A failed transfer to object storage; `status` is the HTTP status, 0 when there was no answer (network). */
export class UploadTransferError extends Error {
  constructor(readonly status: number) {
    super('upload_failed');
  }
}

/**
 * A transfer that moves no byte for this long is given up (counts as "no connection", so the queue
 * repeats it with backoff). A stall timer, not a total one: a slow but moving upload may take as long as it needs.
 */
export const UPLOAD_STALL_MS = 30_000;

/** A timer that is restarted by every sign of life and calls `onStall` when none comes within `ms` (0 = never). */
class StallWatch {
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(
    private readonly ms: number,
    private readonly onStall: () => void,
  ) {}
  stop(): void {
    clearTimeout(this.timer);
  }
  arm(): void {
    this.stop();
    if (this.ms > 0) this.timer = setTimeout(this.onStall, this.ms);
  }
}

/** PUT with progress; fetch cannot report upload progress, XHR can. `signal` aborts the transfer. */
export function putWithProgress(
  ticket: Pick<UploadTicket, 'uploadUrl' | 'method' | 'headers'>,
  body: Blob,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
  stallMs: number = UPLOAD_STALL_MS,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new UploadTransferError(0));
    const xhr = new XMLHttpRequest();
    const stall = new StallWatch(stallMs, () => xhr.abort());
    xhr.open(ticket.method || 'PUT', ticket.uploadUrl);
    for (const [name, value] of Object.entries(ticket.headers ?? {})) {
      xhr.setRequestHeader(name, value);
    }
    xhr.upload.onprogress = (e) => {
      stall.arm();
      if (e.lengthComputable && e.total > 0) onProgress((e.loaded / e.total) * 100);
    };
    xhr.onload = () => {
      stall.stop();
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new UploadTransferError(xhr.status));
      }
    };
    xhr.onerror = () => {
      stall.stop();
      reject(new UploadTransferError(0));
    };
    xhr.onabort = xhr.onerror;
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(body);
    stall.arm();
  });
}

/** What `sendDocument` takes besides the file. */
export interface SendOptions {
  docType?: string;
  onProgress: (percent: number) => void;
  /** Aborts the transfer (a cancelled file in the upload queue). */
  signal?: AbortSignal;
}

/** Register, send, then tell the service to start reading. Returns the document id. */
export async function sendDocument(
  api: Api,
  caseId: string,
  file: PickedFile,
  options: SendOptions,
): Promise<string> {
  const { docType, onProgress, signal } = options;
  const ticket = await api.createDocument(caseId, {
    ...(docType && docType !== 'other' ? { docTypeHint: docType } : {}),
    // `fileProblem` (logic.ts) already refused every type outside ACCEPTED_TYPES, the contract's enum
    contentType: file.type as CreateDocument['contentType'],
    size: file.size,
    filename: file.name,
  });
  await putWithProgress(ticket, file.blob, onProgress, signal);
  await api.completeDocument(caseId, ticket.documentId);
  return ticket.documentId;
}

/** The file input's upload: `sendDocument` without a way to cancel. */
export function uploadDocument(
  api: Api,
  caseId: string,
  file: PickedFile,
  docType: string | undefined,
  onProgress: (percent: number) => void,
): Promise<string> {
  return sendDocument(api, caseId, file, { docType, onProgress });
}

// ---- what the user did in this session ----------------------------------------------------

/**
 * Remembered while the app is open, only for the "taking longer than usual" timing. Which tiles are
 * done or typed by hand comes from the BFF response (filing-service), never from here.
 */
export const sessionMemory = {
  /** First time this client saw a document waiting on the server (epoch ms). */
  firstSeen: {} as Record<string, number>,
  /** When the user last pressed "Try again" on a document (epoch ms). */
  retriedAt: {} as Record<string, number>,
};
