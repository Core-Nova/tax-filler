import type { KindGuides } from './types';

/** Money: the service catalogue, time, extra work and invoices. */
export const MONEY: KindGuides = {
  services: {
    name: ['Услуги', 'Services'],
    what: [
      'Каталогът с услуги и цени. Промяна в цената създава задача да се уведомят клиентите.',
      'The service catalogue with prices. A price change creates a task to notify the clients on it.',
    ],
    screen: '/firm/engagements',
    statuses: {
      live: ['Предлага се.', 'Offered.'],
      retired: ['Вече не се предлага.', 'No longer offered.'],
    },
  },
  'time-entries': {
    name: ['Записано време', 'Time entries'],
    what: ['Записано време по задача или клиент.', 'Time logged against a job or a client.'],
    screen: '/firm/time',
    statuses: {
      open: ['Може да се променя.', 'Can still be changed.'],
      submitted: ['Подадено със седмицата.', 'Submitted with the week.'],
      approved: ['Одобрено.', 'Approved.'],
    },
  },
  timesheets: {
    name: ['Седмични графици', 'Timesheets'],
    what: [
      'Седмичен график. Часовете се броят срещу бюджета на задачите; партньор одобрява седмицата.',
      'The weekly timesheet. Hours count against job budgets; a partner approves the week.',
    ],
    screen: '/firm/time',
    statuses: {
      open: ['Седмицата се попълва.', 'The week is being filled in.'],
      submitted: ['Подадена; чака партньор.', 'Submitted; waiting for a partner.'],
      approved: ['Одобрена.', 'Approved.'],
    },
  },
  'extra-work': {
    name: ['Допълнителна работа', 'Extra work'],
    what: [
      'Допълнителна платена работа извън абонамента; влиза в следващата фактура, освен ако не се фактурира веднага или отпише.',
      'Extra billable work outside the fee; it goes on the next invoice unless billed now or written off.',
    ],
    screen: '/firm/billing',
    statuses: {
      open: ['Още не е фактурирана.', 'Not invoiced yet.'],
      billed: ['Във фактура.', 'On an invoice.'],
      written_off: ['Отписана, с причина.', 'Written off, with a reason.'],
    },
  },
  invoices: {
    name: ['Фактури', 'Invoices'],
    what: [
      'Фактурите идват от ангажиментите в месечно пускане, плюс допълнителната работа. Издадена фактура не се променя; заменя я кредитно известие.',
      'Invoices come from the engagements in a monthly run, plus extra work. An issued invoice never changes; a credit note replaces it.',
    ],
    screen: '/firm/billing',
    statuses: {
      draft: ['Чернова; може да се променя.', 'A draft; can still change.'],
      issued: ['Издадена и изпратена.', 'Issued and sent.'],
      partial: ['Платена частично.', 'Partly paid.'],
      paid: ['Платена.', 'Paid.'],
      overdue: ['Просрочена; тръгват напомняния.', 'Overdue; reminders go out.'],
      credited: ['Анулирана с кредитно известие.', 'Cancelled by a credit note.'],
    },
  },
};
