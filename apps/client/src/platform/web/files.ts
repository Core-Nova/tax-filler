import { downscaleInBrowser } from './imageDownscale';
import type { Files, PickedFile, PickFileOptions } from '../types';

function finish(
  input: HTMLInputElement,
  resolve: (file: PickedFile | null) => void,
  file: PickedFile | null,
): void {
  input.remove();
  resolve(file);
}

/** Opens a hidden file input; resolves null when cancelled. `capture` asks for the camera. */
export function chooseWithInput(
  accept: readonly string[],
  capture: boolean,
): Promise<PickedFile | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept.length > 0) input.accept = accept.join(',');
    if (capture) input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      finish(input, resolve, f ? { name: f.name, type: f.type, size: f.size, blob: f } : null);
    });
    input.addEventListener('cancel', () => finish(input, resolve, null));
    document.body.appendChild(input);
    input.click();
  });
}

/** Opens a hidden file input that takes several files; resolves an empty list when cancelled. */
export function chooseManyWithInput(accept: readonly string[]): Promise<PickedFile[]> {
  if (typeof document === 'undefined') return Promise.resolve([]);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (accept.length > 0) input.accept = accept.join(',');
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const chosen = Array.from(input.files ?? []).map((f) => ({
        name: f.name,
        type: f.type,
        size: f.size,
        blob: f as Blob,
      }));
      input.remove();
      resolve(chosen);
    });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve([]);
    });
    document.body.appendChild(input);
    input.click();
  });
}

/** The browser saves the bytes as a file through a temporary link; nothing leaves the page. */
export function saveBlobInBrowser(name: string, blob: Blob): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return Promise.resolve(true);
}

export function createWebFiles(): Files {
  return {
    available: typeof document !== 'undefined',
    isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    pickFile: (options: PickFileOptions = {}) => chooseWithInput(options.accept ?? [], false),
    pickFiles: (options: PickFileOptions = {}) => chooseManyWithInput(options.accept ?? []),
    saveBlob: saveBlobInBrowser,
    downscaleImage: downscaleInBrowser,
    readBytes: async (file) => new Uint8Array(await file.blob.arrayBuffer()),
  };
}
