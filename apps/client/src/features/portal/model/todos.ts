import type { PortalHome, PortalTodo } from './types';

/** Where tapping a to-do leads. */
export type TodoTarget = 'invoice' | 'documents' | 'approve' | 'later';

const TARGETS: Record<PortalTodo['kind'], TodoTarget> = {
  pay: 'invoice',
  request_item: 'documents',
  approve: 'approve',
  sign: 'later',
  poa: 'later',
  meeting: 'later',
};

export const targetOf = (todo: PortalTodo): TodoTarget => TARGETS[todo.kind];

const KIND_ORDER: PortalTodo['kind'][] = [
  'sign',
  'approve',
  'poa',
  'meeting',
  'request_item',
  'pay',
];

/** To-dos with the earliest due date first (those without a date last), then by kind. */
export function sortedTodos(home: PortalHome): PortalTodo[] {
  return [...home.todos].sort((a, b) => {
    if (a.due !== b.due)
      return a.due === undefined ? 1 : b.due === undefined ? -1 : a.due < b.due ? -1 : 1;
    return KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
  });
}

/** The names of the parts of the home that did not answer. */
export const partialOf = (home: PortalHome): string[] => home.partial ?? [];

/** The request items to upload to: to-dos of the kind `request_item` that carry the item id. */
export function uploadSlots(home: PortalHome): { todo: PortalTodo; itemId: string }[] {
  const slots: { todo: PortalTodo; itemId: string }[] = [];
  for (const todo of home.todos) {
    const itemId = (todo as { itemId?: unknown }).itemId;
    if (todo.kind === 'request_item' && typeof itemId === 'string') slots.push({ todo, itemId });
  }
  return slots;
}
