import type { Copy } from './types';

export interface JourneyStep {
  title: Copy;
  detail: Copy;
  /** The screen the step is done on. */
  href: string;
}

export interface Journey {
  key: string;
  role: Copy;
  summary: Copy;
  steps: JourneyStep[];
}

/** A typical day per role, each step with the screen it happens on. */
export const JOURNEYS: Journey[] = [
  {
    key: 'partner',
    role: ['Партньор', 'Partner'],
    summary: [
      'Преглежда, одобрява и държи кантората в срок.',
      'Reviews, approves and keeps the firm on time.',
    ],
    steps: [
      {
        title: ['Днес', 'Today'],
        detail: [
          'Рисковете, сроковете и чакащото преглед.',
          'Risks, deadlines and what waits for review.',
        ],
        href: '/firm',
      },
      {
        title: ['Преглед на работа', 'Review work'],
        detail: [
          'Одобрява или връща задачи, които не е изготвил.',
          'Approves or sends back jobs they did not prepare.',
        ],
        href: '/firm/pipelines',
      },
      {
        title: ['ЗМИП и оферти', 'AML and proposals'],
        detail: [
          'Одобрява досиетата и пуска офертите.',
          'Approves the files and sends the proposals.',
        ],
        href: '/firm/aml',
      },
      {
        title: ['Седмични графици', 'Timesheets'],
        detail: ['Одобрява седмиците на екипа.', 'Approves the team’s weeks.'],
        href: '/firm/time',
      },
      {
        title: ['Фактури', 'Invoices'],
        detail: ['Месечното пускане и просрочените.', 'The monthly run and the overdue ones.'],
        href: '/firm/billing',
      },
    ],
  },
  {
    key: 'accountant',
    role: ['Счетоводител', 'Accountant'],
    summary: ['Изготвя работата и я подава.', 'Prepares the work and files it.'],
    steps: [
      {
        title: ['Входящи', 'Inbox'],
        detail: ['Поема имейлите и ги насочва.', 'Takes the e-mails and routes them.'],
        href: '/firm/inbox',
      },
      {
        title: ['Документи', 'Documents'],
        detail: ['Подрежда неразпознатите файлове.', 'Sorts the files the rules could not place.'],
        href: '/firm/documents',
      },
      {
        title: ['Работа', 'Work'],
        detail: [
          'Изготвя задачите и ги праща за преглед.',
          'Prepares the jobs and sends them to review.',
        ],
        href: '/firm/pipelines',
      },
      {
        title: ['Подаване', 'Filing'],
        detail: ['Подава готовите с КЕП.', 'Files the ready ones with КЕП.'],
        href: '/firm/pipelines',
      },
      {
        title: ['Време', 'Time'],
        detail: ['Записва часовете и подава седмицата.', 'Logs the hours and submits the week.'],
        href: '/firm/time',
      },
    ],
  },
  {
    key: 'assistant',
    role: ['Асистент', 'Assistant'],
    summary: ['Държи клиентите и документите в ред.', 'Keeps clients and documents in order.'],
    steps: [
      {
        title: ['Искания за документи', 'Documents requests'],
        detail: ['Проследява какво липсва и напомня.', 'Follows what is missing and reminds.'],
        href: '/firm/pipelines',
      },
      {
        title: ['Календар', 'Calendar'],
        detail: ['Срещите и запазените часове.', 'Meetings and booked slots.'],
        href: '/firm/calendar',
      },
      {
        title: ['Клиенти', 'Clients'],
        detail: [
          'Нови клиенти, контакти и достъп до портала.',
          'New clients, contacts and portal access.',
        ],
        href: '/firm/clients',
      },
      {
        title: ['Регистри', 'Registers'],
        detail: ['Изтичащи пълномощни и КЕП.', 'Expiring powers of attorney and КЕП.'],
        href: '/firm/registers',
      },
    ],
  },
];
