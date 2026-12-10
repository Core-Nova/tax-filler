import type { PickedFile } from '../types';

export interface PickerAsset {
  uri: string;
  name?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  size?: number | null;
  fileSize?: number | null;
}

/** Turns a picker result into a PickedFile; the blob is read from the local uri. */
export async function assetToFile(asset: PickerAsset, fallbackType: string): Promise<PickedFile> {
  const blob = await (await fetch(asset.uri)).blob();
  return {
    name: asset.name ?? asset.fileName ?? asset.uri.split('/').pop() ?? 'file',
    type: asset.mimeType ?? (blob.type || fallbackType),
    size: asset.size ?? asset.fileSize ?? blob.size,
    blob,
    uri: asset.uri,
  };
}
