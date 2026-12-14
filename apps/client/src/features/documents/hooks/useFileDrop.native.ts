import { type ComponentRef, type RefObject, useRef } from 'react';
import type { View } from 'react-native';
import type { PickedFile } from '../../../documents/io';

/** Phones have no drag and drop of files; the drop area is not shown there. */
export function useFileDrop(
  _onFiles: (files: PickedFile[]) => void,
  _enabled: boolean,
): { areaRef: RefObject<ComponentRef<typeof View> | null>; dragging: boolean; over: boolean } {
  const areaRef = useRef<ComponentRef<typeof View>>(null);
  return { areaRef, dragging: false, over: false };
}
