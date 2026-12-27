import type { KindGuides } from './types';

/** Monthly work: recurring jobs, document requests, files, client approvals and deadlines. */
export const MONTHLY: KindGuides = {
  'job-templates': {
    name: ['Повтаряща се работа', 'Recurring work'],
    what: [
      'Повтаряща се работа по услуга (ДДС, заплати): всеки месец, тримесечие или година създава задачите.',
      'Recurring work of a service (VAT, payroll): every month, quarter or year it creates the jobs.',
    ],
    screen: '/firm/recurring',
    statuses: {
      active: ['Създава задачи в срок.', 'Creates jobs on time.'],
      paused: ['Спряна; нови задачи не идват.', 'Paused; no new jobs come.'],
    },
  },
  jobs: {
    name: ['Работа', 'Jobs'],
    what: [
      'Работа за клиент. Изготвящият я върши, друг човек я преглежда, клиентът одобрява при нужда, подава се с КЕП и се фактурира.',
      'Work for a client. The preparer does it, a different person reviews it, the client approves it if asked, it is filed with КЕП and invoiced.',
    ],
    screen: '/firm/pipelines',
    statuses: {
      waiting: ['Чака документи или клиента.', 'Waiting for documents or the client.'],
      in_progress: ['Изготвящият работи по нея.', 'The preparer is working on it.'],
      review: [
        'При проверяващия; той не може да е изготвящият.',
        'With the reviewer, who is never the preparer.',
      ],
      client_approval: [
        'Чака одобрение от клиента в портала.',
        'Waiting for the client to approve in the portal.',
      ],
      ready_to_file: ['Готова за подаване с КЕП.', 'Ready to file with КЕП.'],
      filed: [
        'Подадена; разписката отива при клиента. Вече не се отваря.',
        'Filed; the receipt goes to the client. It is never reopened.',
      ],
      invoiced: ['Таксата е във фактура.', 'The fee is on an invoice.'],
    },
  },
  requests: {
    name: ['Искания за документи', 'Documents requests'],
    what: [
      'Списък с документи, поискани от клиента. Всяко качване отмята ред; напомняния тръгват, докато е пълен.',
      'A checklist of documents asked from the client. Every upload ticks an item; reminders go out until it is complete.',
    ],
    screen: '/firm/pipelines',
    statuses: {
      sent: ['Изпратен на клиента.', 'Sent to the client.'],
      viewed: ['Клиентът го е отворил.', 'The client has opened it.'],
      partial: ['Част от документите са дошли.', 'Some documents have arrived.'],
      complete: [
        'Всичко е дошло; работата може да започне.',
        'Everything has arrived; the work can start.',
      ],
      cancelled: ['Оттеглен.', 'Withdrawn.'],
    },
  },
  files: {
    name: ['Файлове', 'Files'],
    what: [
      'Всеки файл принадлежи на една фирма, година и вид. Разпознатите се подреждат сами, останалите чакат човек.',
      'Every file belongs to one company, one year and one type. Recognised files are sorted automatically; the rest wait for a person.',
    ],
    screen: '/firm/documents',
    statuses: {
      uploading: ['Качва се.', 'Uploading.'],
      to_sort: [
        'Правилата не го познаха; чака човек да го подреди.',
        'The rules could not place it; waiting to be sorted.',
      ],
      received: ['Получен и подреден.', 'Received and sorted.'],
      reviewed: ['Проверен.', 'Checked.'],
      booked: ['Осчетоводен; вече не се променя.', 'Booked; it no longer changes.'],
      unreadable: ['Не се чете; иска се отново.', 'Unreadable; asked for again.'],
      not_needed: ['Не е нужен.', 'Not needed.'],
      rejected: ['Отхвърлен (вид или размер).', 'Rejected (type or size).'],
    },
  },
  approvals: {
    name: ['Одобрения от клиента', 'Client approvals'],
    what: [
      'Проверяващият иска одобрение от клиента преди подаване. Одобрението движи задачата към „Готова за подаване“.',
      'The reviewer asks the client to approve before filing. Approval moves the job to Ready to file.',
    ],
    screen: '/firm/pipelines',
    statuses: {
      sent: ['Чака клиента.', 'Waiting for the client.'],
      approved: ['Клиентът одобри.', 'The client approved.'],
      query: [
        'Клиентът пита нещо; отговорът е в съобщенията.',
        'The client has a question; answered in Messages.',
      ],
    },
  },
  registrations: {
    name: ['Регистрации и удостоверения', 'Registrations and certificates'],
    what: [
      'Заявление на клиент пред Агенцията по вписванията, НАП или НОИ: документи, подпис, входящ номер, вписване и работата след него.',
      'A client’s application to the Registry Agency, the NRA or the NSSI: documents, signature, incoming number, entry and the work after it.',
    ],
    screen: '/firm/registrations',
    statuses: {
      preparing: [
        'Документите се събират и попълват.',
        'The documents are collected and filled in.',
      ],
      waiting_client: [
        'Документите или подписът са при клиента.',
        'The documents or the signature are with the client.',
      ],
      signed: ['Подписано; остава да се подаде.', 'Signed; it is still to be filed.'],
      filed: [
        'Подадено, с входящ номер. Чака се институцията.',
        'Filed, with its incoming number. The authority decides next.',
      ],
      instructions: [
        'Институцията даде указания със срок. Изпълни ги навреме.',
        'The authority gave instructions with a date. Answer them in time.',
      ],
      entered: [
        'Вписано или издадено. Създай работата, която следва.',
        'Entered or issued. Create the work that follows.',
      ],
      refused: ['Отказано. Може да се подготви отново.', 'Refused. It can be prepared again.'],
      withdrawn: [
        'Оттеглено преди решение. Може да се подготви отново.',
        'Withdrawn before a decision. It can be prepared again.',
      ],
    },
  },
  deadlines: {
    name: ['Срокове', 'Deadlines'],
    what: [
      'Срокове, които кантората не бива да изпусне; идват от правилата за годината, с напомняния преди тях.',
      'Dates the firm must not miss; they come from the year’s rules, with reminders before.',
    ],
    screen: '/firm/penalties',
    statuses: {
      upcoming: ['Предстои.', 'Coming up.'],
      met: ['Спазен.', 'Met.'],
      missed: ['Изпуснат; вижте глобата.', 'Missed; see the fine.'],
    },
  },
};
