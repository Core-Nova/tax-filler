import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** Text of every page of a PDF, whitespace collapsed to single spaces (a wrapped heading reads as one line). */
export async function pdfPagesText(bytes: Uint8Array): Promise<string[]> {
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const words = content.items.map((item) => ('str' in item ? item.str : ''));
    pages.push(words.join(' ').replace(/\s+/g, ' ').trim());
  }
  await doc.destroy();
  return pages;
}

/**
 * The text of the attachment sheet of one form: from its heading up to the next sheet heading (or the end).
 * Null when the heading is not in the PDF.
 */
export function sheetText(pages: string[], form: string): string | null {
  const text = pages.join(' \n ');
  const marker = /Приложение към декларацията, част III ред \d+: образец (\d{4})/g;
  const marks = [...text.matchAll(marker)].map((m) => ({ form: m[1], at: m.index ?? 0 }));
  const at = marks.findIndex((m) => m.form === form);
  if (at < 0) return null;
  const end = marks[at + 1]?.at ?? text.length;
  return text.slice(marks[at]!.at, end);
}
