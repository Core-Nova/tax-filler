import { type RefObject, useEffect } from 'react';
import { Platform } from 'react-native';

type Node = (HTMLElement & { draggable: boolean }) | null;

const nodeOf = (ref: RefObject<unknown>): Node => {
  const node = ref.current as Node | undefined;
  return Platform.OS === 'web' && node && typeof node.addEventListener === 'function' ? node : null;
};

/** The `dragstart` listener of a card: it says which record the drag carries. */
const startOf = (id: string) => (event: DragEvent) => {
  event.dataTransfer?.setData('text/plain', id);
};

const allowDrop = (event: DragEvent) => event.preventDefault();

/** The `drop` listener of a column: it hands over the id the card carried. */
const dropOf = (onDrop: (id: string) => void) => (event: DragEvent) => {
  event.preventDefault();
  const id = event.dataTransfer?.getData('text/plain');
  if (id) onDrop(id);
};

/** On a web browser, makes the element draggable and says which record it carries; on a phone it does nothing. */
export function useDragSource(ref: RefObject<unknown>, id: string): void {
  useEffect(() => {
    const node = nodeOf(ref);
    if (!node) return undefined;
    const start = startOf(id);
    node.draggable = true;
    node.addEventListener('dragstart', start);
    return () => node.removeEventListener('dragstart', start);
  }, [ref, id]);
}

/** On a web browser, lets a dragged card be dropped on the element; `onDrop` gets the record id it carried. */
export function useDropTarget(ref: RefObject<unknown>, onDrop: (id: string) => void): void {
  useEffect(() => {
    const node = nodeOf(ref);
    if (!node) return undefined;
    const drop = dropOf(onDrop);
    node.addEventListener('dragover', allowDrop);
    node.addEventListener('drop', drop);
    return () => {
      node.removeEventListener('dragover', allowDrop);
      node.removeEventListener('drop', drop);
    };
  }, [ref, onDrop]);
}
