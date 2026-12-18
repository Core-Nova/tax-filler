import type { SaveResult } from '../model/types';

/** Web: the browser saves the text as a file through a temporary link; nothing leaves the page. */
export async function saveTextFile(
  fileName: string,
  text: string,
  mimeType = 'application/json',
): Promise<SaveResult> {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // the browser has started the save by the time the click returns; give it a moment before freeing the memory
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
