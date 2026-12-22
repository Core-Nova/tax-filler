import { describe, expect, it } from 'vitest';
import type { PortalTodo } from '../src/models/portal.js';
import { rankOf, rankTodos, splitFirst } from '../src/services/portalHomeRank.js';

const todo = (
  kind: PortalTodo['kind'],
  id: string,
  over: Partial<PortalTodo> = {},
): PortalTodo => ({ kind, id, title: id, ...over });
const overdue = { key: 'overdue', tone: 'danger' } as const;
const ids = (todos: PortalTodo[]) => todos.map((t) => t.id);

describe('portal home ranking (AF51)', () => {
  it('an overdue payment, approvals, powers of attorney, uploads, proposals, the questionnaire, invitations, then the rest', () => {
    const all = [
      todo('meeting', 'meeting'),
      todo('pay', 'due-later', { status: { key: 'issued', tone: 'info' } }),
      todo('invitation', 'invitation'),
      todo('questionnaire', 'questionnaire'),
      todo('sign', 'proposal'),
      todo('request_item', 'upload'),
      todo('poa', 'poa'),
      todo('approve', 'approval'),
      todo('pay', 'overdue', { status: overdue }),
    ];
    expect(ids(rankTodos(all))).toEqual([
      'overdue',
      'approval',
      'poa',
      'upload',
      'proposal',
      'questionnaire',
      'invitation',
      'due-later',
      'meeting',
    ]);
  });

  it('a payment is overdue by its status; other payments rank after invitations', () => {
    expect(rankOf(todo('pay', 'a', { status: overdue }))).toBe('overdue_payment');
    expect(rankOf(todo('pay', 'a'))).toBe('pay');
    expect(rankOf(todo('approve', 'a', { status: overdue }))).toBe('approve');
  });

  it('within a rank the earlier due date first, none last, then by id', () => {
    const list = [
      todo('approve', 'c'),
      todo('approve', 'b', { due: '2026-12-20' }),
      todo('approve', 'a', { due: '2026-12-20' }),
      todo('approve', 'd', { due: '2026-12-01' }),
      todo('approve', 'a2'),
    ];
    expect(ids(rankTodos(list))).toEqual(['d', 'a', 'b', 'a2', 'c']);
  });

  it('the same input in any order gives the same list, and the input is left alone', () => {
    const list = [todo('sign', 'x'), todo('sign', 'y'), todo('approve', 'z')];
    const before = ids(list);
    expect(ids(rankTodos([...list].reverse()))).toEqual(ids(rankTodos(list)));
    expect(ids(list)).toEqual(before);
  });

  it('splits the first task from the others; nothing to do has no first', () => {
    const { first, waiting } = splitFirst([todo('sign', 's'), todo('approve', 'a')]);
    expect(first?.id).toBe('a');
    expect(ids(waiting)).toEqual(['s']);
    const none = splitFirst([]);
    expect(none.first).toBeUndefined();
    expect(none.waiting).toEqual([]);
  });
});
