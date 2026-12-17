/**
 * A minimal PDF writer: one JPEG per page, stored as it is (DCTDecode), so nothing is re-encoded and
 * the size is the sum of the pictures plus a few hundred bytes a page. No text, no fonts, no
 * dependency. Pure.
 */
export interface PdfPage {
  jpeg: Uint8Array;
  /** Pixels of the picture. */
  width: number;
  height: number;
}

/** 150 dots per inch: 72 points per inch divided by 150. */
export const POINTS_PER_PIXEL = 72 / 150;

function ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

function points(pixels: number): string {
  return (Math.round(pixels * POINTS_PER_PIXEL * 100) / 100).toString();
}

/** Joins the parts and remembers where each object started (for the cross-reference table). */
class Writer {
  private readonly parts: Uint8Array[] = [];
  private length = 0;
  readonly offsets: number[] = [];

  write(part: Uint8Array | string): void {
    const bytes = typeof part === 'string' ? ascii(part) : part;
    this.parts.push(bytes);
    this.length += bytes.length;
  }

  object(id: number, head: string, stream?: Uint8Array): void {
    this.offsets[id] = this.length;
    this.write(`${id} 0 obj\n${head}\n`);
    if (stream) {
      this.write('stream\n');
      this.write(stream);
      this.write('\nendstream\n');
    }
    this.write('endobj\n');
  }

  get size(): number {
    return this.length;
  }

  bytes(): Uint8Array {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const part of this.parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}

function pad10(n: number): string {
  return n.toString().padStart(10, '0');
}

/** The PDF of `pages`, in order; at least one page. */
export function buildPdf(pages: readonly PdfPage[]): Uint8Array {
  if (pages.length === 0) throw new Error('no_pages');
  const w = new Writer();
  w.write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  w.object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  w.object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  pages.forEach((page, i) => {
    const pageId = 3 + i * 3;
    const w0 = points(page.width);
    const h0 = points(page.height);
    w.object(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w0} ${h0}] ` +
        `/Resources << /XObject << /Im0 ${pageId + 2} 0 R >> >> /Contents ${pageId + 1} 0 R >>`,
    );
    const draw = ascii(`q ${w0} 0 0 ${h0} 0 0 cm /Im0 Do Q`);
    w.object(pageId + 1, `<< /Length ${draw.length} >>`, draw);
    w.object(
      pageId + 2,
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>`,
      page.jpeg,
    );
  });
  const count = 3 + pages.length * 3;
  const xrefAt = w.size;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let id = 1; id < count; id++) xref += `${pad10(w.offsets[id] as number)} 00000 n \n`;
  w.write(xref);
  w.write(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);
  return w.bytes();
}
