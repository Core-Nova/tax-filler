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

export function createWebFiles(): Files {
  return {
    available: typeof document !== 'undefined',
    pickFile: (options: PickFileOptions = {}) => chooseWithInput(options.accept ?? [], false),
    readBytes: async (file) => new Uint8Array(await file.blob.arrayBuffer()),
  };
}
