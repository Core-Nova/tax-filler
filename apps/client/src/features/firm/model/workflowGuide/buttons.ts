import type { Copy } from './types';

/** What the buttons of one screen start. */
export interface ButtonRow {
  where: Copy;
  buttons: Copy;
  what: Copy;
  href: string;
}

export const BUTTONS: ButtonRow[] = [
  {
    where: ['Запис (страничен панел)', 'A record (side sheet)'],
    buttons: ['Следваща стъпка, Редакция, Премахване', 'Next step, Edit, Remove'],
    what: [
      'Следващата стъпка е разрешеният от сървъра преход; премахването винаги иска потвърждение.',
      'The next step is the move the server allows now; removing always asks to confirm.',
    ],
    href: '/firm',
  },
  {
    where: ['Работа', 'Pipelines'],
    buttons: [
      'Към преглед, Одобряване, Връщане, Подаване',
      'Send to review, Approve, Send back, File',
    ],
    what: [
      'Движат задачата по статусите; проверяващият не може да е изготвящият.',
      'Move the job along its statuses; the reviewer is never the preparer.',
    ],
    href: '/firm/pipelines',
  },
  {
    where: ['Входящи', 'Inbox'],
    buttons: [
      'Поемане, Възлагане, Отлагане, Към задача, Готово',
      'Take, Assign, Snooze, To task, Done',
    ],
    what: ['Дават на имейла отговорник или изход.', 'Give the e-mail an owner or a way out.'],
    href: '/firm/inbox',
  },
  {
    where: ['Клиент', 'A client'],
    buttons: ['Искане за документи, Съобщение, Напускане', 'Request documents, Message, Offboard'],
    what: [
      'Искане изпраща списък в портала; напускането пуска задачите по предаването.',
      'A request sends a checklist to the portal; offboarding starts the handover tasks.',
    ],
    href: '/firm/clients',
  },
  {
    where: ['Фактури', 'Billing'],
    buttons: [
      'Издаване, Плащане, Напомняне, Кредитно известие',
      'Issue, Record payment, Remind, Credit note',
    ],
    what: [
      'Издадената фактура не се променя; кредитното известие я заменя.',
      'An issued invoice never changes; a credit note replaces it.',
    ],
    href: '/firm/billing',
  },
  {
    where: ['Време', 'Time'],
    buttons: ['Таймер, Подаване на седмицата, Одобряване', 'Timer, Submit the week, Approve'],
    what: [
      'Часовете отиват в бюджетите и във фактурирането.',
      'Hours go to the budgets and to billing.',
    ],
    href: '/firm/time',
  },
  {
    where: ['Екип', 'Team'],
    buttons: ['Покана, Отсъствие, Деактивиране', 'Invite, Absence, Deactivate'],
    what: [
      'Деактивирането иска на кого да се предаде работата.',
      'Deactivating asks who takes over the work.',
    ],
    href: '/firm/team',
  },
];
