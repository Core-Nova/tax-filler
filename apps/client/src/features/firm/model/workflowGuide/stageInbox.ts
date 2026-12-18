import type { KindGuides } from './types';

/** Inbox and follow-up: e-mails in triage, threads, tasks, NRA letters and pinned facts. */
export const INBOX: KindGuides = {
  'triage-items': {
    name: ['Входящи имейли', 'Inbox e-mails'],
    what: [
      'Всеки имейл към свързана поща идва във Входящи и излиза с отговорник, клиент, задача, отговор или архив.',
      'Every e-mail to a connected inbox lands in the Inbox and leaves with an owner, a client, a task, a reply or the archive.',
    ],
    screen: '/firm/inbox',
    statuses: {
      new: ['Никой не го е поел.', 'Nobody has taken it.'],
      assigned: ['Има отговорник.', 'Has an owner.'],
      waiting: ['Чака отговор от някого.', 'Waiting for someone to answer.'],
      snoozed: ['Отложен до дата.', 'Snoozed until a date.'],
      done: ['Приключен.', 'Done.'],
    },
  },
  threads: {
    name: ['Разговори', 'Conversations'],
    what: ['Разговор с клиента в портала.', 'A conversation with the client in the portal.'],
    screen: '/firm/inbox',
    statuses: {
      open: ['Текущ.', 'Ongoing.'],
      archived: ['Архивиран.', 'Archived.'],
    },
  },
  messages: {
    name: ['Съобщения', 'Messages'],
    what: ['Едно съобщение в разговор.', 'One message in a conversation.'],
    screen: '/firm/inbox',
    statuses: {
      received: ['Пристигнало, непрочетено.', 'Arrived, unread.'],
      read: ['Прочетено.', 'Read.'],
      sent: ['Изпратено от кантората.', 'Sent by the firm.'],
    },
  },
  tasks: {
    name: ['Задачи', 'Tasks'],
    what: [
      'Вътрешна задача с отговорник, срок и по желание клиент; идва от Днес, от клиент, от Входящи или от правило.',
      'An internal to-do with an owner, a due date and optionally a client; from Today, a client, the Inbox or a rule.',
    ],
    screen: '/firm',
    statuses: {
      open: ['Не е започната.', 'Not started.'],
      in_progress: ['Работи се.', 'Being worked on.'],
      done: ['Готова.', 'Done.'],
      cancelled: ['Отменена.', 'Cancelled.'],
    },
  },
  'nra-letters': {
    name: ['Писма от НАП', 'NRA letters'],
    what: [
      'Писмо от НАП. Отговорът се изготвя, одобрява се от партньор, който не го е писал, и се подава с КЕП.',
      'A letter from the NRA. The reply is drafted, approved by a partner who did not write it, and filed with КЕП.',
    ],
    screen: '/firm/nra',
    statuses: {
      received: ['Получено.', 'Received.'],
      drafting: ['Отговорът се пише.', 'The reply is being drafted.'],
      approval: ['Отговорът чака одобрение.', 'The reply waits for approval.'],
      filed: ['Отговорът е подаден.', 'The reply has been filed.'],
      closed: ['Приключено.', 'Closed.'],
    },
  },
  facts: {
    name: ['Закачени факти', 'Pinned facts'],
    what: [
      'Факт, закачен на страницата на клиента, за да го виждат всички.',
      'A fact pinned on the client page for everyone to see.',
    ],
    screen: '/firm/clients',
    statuses: { pinned: ['Закачен; откачането го изтрива.', 'Pinned; unpinning deletes it.'] },
  },
};
