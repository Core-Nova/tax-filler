/** True when a drag carries files (not text or a link): only those are taken or held back. */
export function dragHasFiles(types: ArrayLike<string> | null | undefined): boolean {
  if (!types) return false;
  return Array.from(types).includes('Files');
}

/** The files of a drop or a file input as the app's `PickedFile` list. */
export function pickedFromList(
  list: ArrayLike<{ name: string; type: string; size: number }> | null | undefined,
): { name: string; type: string; size: number; blob: Blob }[] {
  if (!list) return [];
  return Array.from(list).map((f) => ({
    name: f.name,
    type: f.type,
    size: f.size,
    blob: f as unknown as Blob,
  }));
}
