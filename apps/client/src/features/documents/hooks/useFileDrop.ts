import { type ComponentRef, type RefObject, useEffect, useRef, useState } from 'react';
import type { View } from 'react-native';
import type { PickedFile } from '../../../documents/io';
import { dragHasFiles, pickedFromList } from '../model/dragTypes';

type Node = { contains(other: unknown): boolean };

/** Is this drag event over the drop area? */
function inside(area: RefObject<unknown>, e: DragEvent): boolean {
  const node = area.current as Node | null;
  return (
    node !== null &&
    typeof node.contains === 'function' &&
    e.target instanceof Node &&
    node.contains(e.target)
  );
}

interface Context {
  area: RefObject<unknown>;
  setState: (s: { dragging: boolean; over: boolean }) => void;
  getState: () => { dragging: boolean; over: boolean };
  onFiles: () => (files: PickedFile[]) => void;
}

function onMove(ctx: Context, e: DragEvent): void {
  if (!dragHasFiles(e.dataTransfer?.types)) return;
  e.preventDefault();
  const over = inside(ctx.area, e);
  if (e.dataTransfer) e.dataTransfer.dropEffect = over ? 'copy' : 'none';
  const now = ctx.getState();
  if (!now.dragging || now.over !== over) ctx.setState({ dragging: true, over });
}

function onDrop(ctx: Context, e: DragEvent): void {
  if (!dragHasFiles(e.dataTransfer?.types)) return;
  e.preventDefault();
  ctx.setState({ dragging: false, over: false });
  if (inside(ctx.area, e)) ctx.onFiles()(pickedFromList(e.dataTransfer?.files));
}

/** Listens on the window until `signal` aborts. */
function listen(ctx: Context, signal: AbortSignal): void {
  const idle = { dragging: false, over: false };
  window.addEventListener('dragenter', (e) => onMove(ctx, e), { signal });
  window.addEventListener('dragover', (e) => onMove(ctx, e), { signal });
  window.addEventListener('dragleave', (e) => e.relatedTarget === null && ctx.setState(idle), {
    signal,
  });
  window.addEventListener('drop', (e) => onDrop(ctx, e), { signal });
  window.addEventListener('dragend', () => ctx.setState(idle), { signal });
}

/**
 * Web: files dragged over the page. While files are being dragged the area is marked (`dragging`,
 * `over` for the area itself); a drop on the area hands the files to `onFiles`. A drop anywhere
 * else on the page is refused (default prevented), so the browser never opens the file in place of
 * the app. Nothing is read from the files here.
 */
export function useFileDrop(
  onFiles: (files: PickedFile[]) => void,
  enabled: boolean,
): { areaRef: RefObject<ComponentRef<typeof View> | null>; dragging: boolean; over: boolean } {
  const areaRef = useRef<ComponentRef<typeof View>>(null);
  const [state, setState] = useState({ dragging: false, over: false });
  const latest = useRef({ onFiles, state });
  latest.current = { onFiles, state };

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;
    const controller = new AbortController();
    listen(
      {
        area: areaRef,
        setState,
        getState: () => latest.current.state,
        onFiles: () => latest.current.onFiles,
      },
      controller.signal,
    );
    return () => controller.abort();
  }, [enabled]);

  return { areaRef, ...state };
}
