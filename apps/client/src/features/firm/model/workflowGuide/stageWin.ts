import type { KindGuides } from './types';

/** Win a client: from the first enquiry to a signed proposal, with the AML file before the offer. */
export const WIN: KindGuides = {
  leads: {
    name: ['Запитвания', 'Enquiries'],
    what: [
      'Запитване от бъдещ клиент, от първия контакт до спечелен или загубен.',
      'An enquiry from a prospective client, from the first contact to won or lost.',
    ],
    screen: '/firm/leads',
    statuses: {
      new: ['Току-що постъпило, никой не е отговорил.', 'Just came in; nobody has replied yet.'],
      contacted: ['Говорили сме с тях.', 'We have talked to them.'],
      proposal_sent: ['Получили са оферта.', 'They have a proposal.'],
      won: ['Станаха клиент.', 'They became a client.'],
      lost: ['Не продължиха; остава за справка.', 'They did not go ahead; kept for reference.'],
    },
  },
  meetings: {
    name: ['Срещи', 'Meetings'],
    what: [
      'Среща с клиент или в кантората. Клиентът приема покана или си запазва час от портала.',
      'A meeting with a client or inside the firm. Clients accept an invite or book a slot in the portal.',
    ],
    screen: '/firm/calendar',
    statuses: {
      scheduled: ['Насрочена, чака отговор.', 'Scheduled, waiting for an answer.'],
      accepted: ['Поканените са приели.', 'The invitees accepted.'],
      done: ['Проведена; бележките се пишат след нея.', 'Held; notes are written after.'],
      cancelled: ['Отменена.', 'Cancelled.'],
    },
  },
  'aml-files': {
    name: ['Досиета по ЗМИП', 'AML files'],
    what: [
      'Досие по ЗМИП: проверки на клиента и действителните собственици преди офертата.',
      'The AML (ЗМИП) file: checks on the client and its owners before the proposal.',
    ],
    screen: '/firm/aml',
    statuses: {
      draft: ['Проверките се попълват.', 'The checks are being filled in.'],
      submitted: ['Подадено за одобрение от партньор.', 'Sent to a partner for approval.'],
      approved: ['Одобрено; офертата може да тръгне.', 'Approved; the proposal may go out.'],
      rejected: ['Отказано; клиентът не се приема.', 'Refused; the client is not taken on.'],
      rereview: [
        'Срокът за преглед дойде; проверките се правят отново.',
        'Due for review; the checks are redone.',
      ],
    },
  },
  proposals: {
    name: ['Оферти', 'Proposals'],
    what: [
      'Услуги и цени от каталога, подписани от клиента онлайн. Подписът създава ангажиментите, повтарящата се работа и таксуването.',
      'Services and fees from the catalogue, signed online by the client. Signing creates the engagements, the recurring work and the billing.',
    ],
    screen: '/firm/leads',
    statuses: {
      draft: [
        'Пише се; клиентът още не я вижда.',
        'Being written; the client does not see it yet.',
      ],
      sent: ['Изпратена на клиента.', 'Sent to the client.'],
      viewed: ['Клиентът я е отворил.', 'The client has opened it.'],
      signed: ['Подписана; вече не се променя.', 'Signed; it no longer changes.'],
      declined: ['Клиентът отказа.', 'The client said no.'],
      withdrawn: ['Оттеглена от кантората.', 'Withdrawn by the firm.'],
    },
  },
};
