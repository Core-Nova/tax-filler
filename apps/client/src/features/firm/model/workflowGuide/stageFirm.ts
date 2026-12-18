import type { KindGuides } from './types';

/** Run the firm: people, cover, signatures, inboxes, templates and the automations. */
export const FIRM: KindGuides = {
  members: {
    name: ['Членове', 'Members'],
    what: [
      'Хората в кантората. Деактивирането предава клиентите и работата им на колега.',
      'People in the firm. Deactivating someone hands their clients and open work to a colleague.',
    ],
    screen: '/firm/team',
    statuses: {
      active: ['Работи в кантората.', 'Works in the firm.'],
      inactive: ['Деактивиран.', 'Deactivated.'],
    },
  },
  invites: {
    name: ['Покани', 'Invitations'],
    what: [
      'Покана за колега с роля; двуфакторното влизане е задължително.',
      'An invitation for a colleague with a role; two-step sign-in is required.',
    ],
    screen: '/firm/team',
    statuses: {
      open: ['Изпратена, неприета.', 'Sent, not accepted.'],
      accepted: ['Приета.', 'Accepted.'],
      cancelled: ['Отменена.', 'Cancelled.'],
      expired: ['Изтекла.', 'Expired.'],
    },
  },
  absences: {
    name: ['Отсъствия', 'Absences'],
    what: [
      'Планирано отсъствие с човек, който замества. Докато трае, работата и имейлите отиват при заместника.',
      'A planned absence that names who covers. While it runs, work and e-mails go to the cover.',
    ],
    screen: '/firm/team',
    statuses: { set: ['Записано, с заместник.', 'Recorded, with a cover.'] },
  },
  assignments: {
    name: ['Разпределения', 'Assignments'],
    what: [
      'Кой работи по клиентската група и дали тя е с ограничен достъп.',
      'Who works on a client group and whether it is restricted.',
    ],
    screen: '/firm/clients',
    statuses: { active: ['В сила.', 'In force.'] },
  },
  keps: {
    name: ['КЕП', 'E-signatures (КЕП)'],
    what: [
      'Квалифициран електронен подпис (КЕП) на човек. Изтекъл КЕП не може да подава.',
      'A person’s qualified e-signature (КЕП). An expired КЕП cannot be used to file.',
    ],
    screen: '/firm/registers',
    statuses: {
      valid: ['Валиден.', 'Valid.'],
      ordered: ['Поръчан нов.', 'A new one is ordered.'],
    },
  },
  mailboxes: {
    name: ['Пощи', 'Mailboxes'],
    what: [
      'Обща или лична поща, свързана с Входящи, с пробен имейл за проверка.',
      'A shared or personal inbox connected to the Inbox, with a test e-mail to confirm.',
    ],
    screen: '/firm/more',
    statuses: {
      setup: ['Настройва се.', 'Being set up.'],
      testing: ['Чака пробния имейл.', 'Waiting for the test e-mail.'],
      live: ['Работи.', 'Live.'],
      paused: ['Спряна.', 'Paused.'],
    },
  },
  templates: {
    name: ['Шаблони', 'Templates'],
    what: [
      'Шаблони за имейли и документи. Новите са чернови до публикуване.',
      'Templates for e-mails and documents. New ones are drafts until published.',
    ],
    screen: '/firm/templates',
    statuses: {
      draft: ['Чернова.', 'Draft.'],
      live: ['Публикуван, в употреба.', 'Published, in use.'],
      archived: ['Архивиран.', 'Archived.'],
    },
  },
  automations: {
    name: ['Автоматизации', 'Automations'],
    what: [
      'Правило: когато нещо стане, системата прави следващата стъпка и я записва в историята на записа.',
      'A rule: when something happens, the system takes the next step and writes it to the record’s history.',
    ],
    screen: '/firm/pipelines',
    statuses: {
      on: ['Работи.', 'On.'],
      off: ['Изключено; стъпката остава за хората.', 'Off; the step is left to staff.'],
    },
  },
};
