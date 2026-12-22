import type { PortalHome, PortalTodo } from './types';

/** Where tapping a to-do leads. */
export type TodoTarget = 'invoice' | 'documents' | 'approve' | 'questionnaire' | 'later';

const TARGETS: Record<PortalTodo['kind'], TodoTarget> = {
  pay: 'invoice',
  request_item: 'documents',
  approve: 'approve',
  questionnaire: 'questionnaire',
  sign: 'later',
  poa: 'later',
  meeting: 'later',
  invitation: 'later',
  document_later: 'later',
};

export const targetOf = (todo: PortalTodo): TodoTarget => TARGETS[todo.kind];

/**
 * The home as the BFF ordered it: the task to do first and the ones waiting. The client never sorts (the order is the
 * same on web and phone, decided in the BFF).
 */
export function homeParts(home: PortalHome): { first?: PortalTodo; waiting: PortalTodo[] } {
  const waiting = home.waiting ?? [];
  return home.first ? { first: home.first, waiting } : { waiting };
}

/** The month of the firm's filing line, written in the app language ("December 2026"). */
export function monthLabel(month: string, language: string): string {
  const [year, number] = month.split('-').map(Number);
  if (!year || !number) return month;
  return new Intl.DateTimeFormat(language, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(Date.UTC(year, number - 1, 1));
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
