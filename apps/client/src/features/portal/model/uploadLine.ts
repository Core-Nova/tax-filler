export type UploadState = 'uploading' | 'done' | 'failed' | 'refused';

/** Codes that carry no more than "it did not work": the portal's own failed line says that already. */
const PLAIN = new Set(['generic', 'upload_failed']);

/**
 * The line under an upload: a specific reason (no connection, file too large, security check) read with the
 * upload queue's texts, otherwise the portal's own line for the state.
 */
export function uploadLine(
  state: UploadState,
  reason: string | undefined,
  texts: { copy: (key: string) => string; error: (code: string) => string },
): string {
  const specific = (state === 'failed' || state === 'refused') && reason && !PLAIN.has(reason);
  return specific ? texts.error(reason) : texts.copy(`portal.upload.${state}`);
}
