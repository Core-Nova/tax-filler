/**
 * QR code of a link as rows of runs of dark modules. The encoder is `toqr` (already installed as a dependency of
 * Expo; byte mode, error correction M); this file only reshapes its flat matrix for the view.
 */
import { toQR } from 'toqr';

export interface QrRow {
  /** [start, length] of each run of dark modules in the row. */
  runs: [number, number][];
}

export interface Qr {
  /** Modules per side. */
  size: number;
  rows: QrRow[];
}

export function encodeQr(content: string): Qr {
  // 0 is error correction level M
  const flat = toQR(content, 0);
  const size = Math.round(Math.sqrt(flat.length));
  const rows: QrRow[] = [];
  for (let y = 0; y < size; y++) {
    const runs: [number, number][] = [];
    let start = -1;
    for (let x = 0; x <= size; x++) {
      const dark = x < size && flat[y * size + x] === 1;
      if (dark && start < 0) start = x;
      if (!dark && start >= 0) {
        runs.push([start, x - start]);
        start = -1;
      }
    }
    rows.push({ runs });
  }
  return { size, rows };
}
