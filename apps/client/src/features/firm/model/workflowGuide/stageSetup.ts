import type { KindGuides } from './types';

/** Set them up: the client group, its companies and people, portal access, powers of attorney and engagements. */
export const SETUP: KindGuides = {
  clients: {
    name: ['Клиенти', 'Clients'],
    what: [
      'Клиентската група: семейство или собственик с неговите фирми. Един разговор, един портал, една фактура.',
      'The client group: a family or owner with their companies. One conversation, one portal, one invoice.',
    ],
    screen: '/firm/clients',
    statuses: {
      prospect: [
        'Бъдещ клиент; става клиент, когато подпише оферта.',
        'A prospect; becomes a client when a proposal is signed.',
      ],
      client: ['Активен клиент.', 'An active client.'],
      leaving: [
        'Напуска; задачите по предаването се вършат.',
        'Leaving; the handover tasks are being done.',
      ],
      former: [
        'Бивш клиент; досието е само за четене, докато не се върне.',
        'A former client; the file is read-only until they are taken back.',
      ],
      lost: [
        'Потенциален клиент, който не стана клиент; може да се отвори отново.',
        'A prospect that did not become a client; it can be reopened.',
      ],
    },
  },
  entities: {
    name: ['Фирми и лица', 'Companies and people'],
    what: [
      'Фирма или лице в клиентската група, със свои услуги и документи.',
      'A company or person in the client group, with its own services and documents.',
    ],
    screen: '/firm/clients',
    statuses: {
      active: ['Работи.', 'Trading.'],
      dormant: ['Без дейност.', 'Dormant, no activity.'],
      closed: ['Закрита.', 'Closed.'],
    },
  },
  contacts: {
    name: ['Контакти', 'Contacts'],
    what: [
      'Човек при клиента, с роли по фирми.',
      'A person at the client, with roles per company.',
    ],
    screen: '/firm/clients',
    statuses: {
      active: ['Актуален контакт.', 'A current contact.'],
      inactive: ['Напуснал фирмата.', 'Has left the company.'],
    },
  },
  'related-people': {
    name: ['Свързани лица', 'Related people'],
    what: [
      'Свързано лице на клиента (съпруг, съдружник).',
      'A person related to the client (spouse, partner).',
    ],
    screen: '/firm/clients',
    statuses: { active: ['Записано при клиента.', 'Recorded on the client.'] },
  },
  'portal-access': {
    name: ['Достъп до портала', 'Portal access'],
    what: [
      'Кой от клиента влиза в портала и какво може там.',
      'Who at the client uses the portal and what they may do there.',
    ],
    screen: '/firm/clients',
    statuses: {
      invited: ['Поканен, още не е влязъл.', 'Invited, not signed in yet.'],
      active: ['Ползва портала.', 'Uses the portal.'],
      removed: ['Достъпът е спрян.', 'Access removed.'],
    },
  },
  poas: {
    name: ['Пълномощни', 'Powers of attorney'],
    what: [
      'Пълномощно за НАП или НОИ. Клиентът подписва, кантората го регистрира; преди изтичане идва задача.',
      'A power of attorney for the NRA or NSSI. The client signs, the firm registers it; a task comes before it expires.',
    ],
    screen: '/firm/registers',
    statuses: {
      draft: ['Подготвя се.', 'Being prepared.'],
      signing: ['Чака подписа на клиента.', 'Waiting for the client to sign.'],
      signed: ['Подписано, още не е регистрирано.', 'Signed, not yet registered.'],
      active: ['Регистрирано и в сила.', 'Registered and in force.'],
      renewing: ['Изтича скоро; подновява се.', 'Expiring soon; being renewed.'],
      revoked: ['Оттеглено.', 'Revoked.'],
    },
  },
  engagements: {
    name: ['Ангажименти', 'Engagements'],
    what: [
      'Услуга, която кантората върши за фирма, с цена. От нея идват повтарящата се работа и фактурите.',
      'A service the firm does for a company, with its fee. Recurring work and invoices come from it.',
    ],
    screen: '/firm/engagements',
    statuses: {
      active: ['Тече.', 'Running.'],
      ended: ['Приключила; нови задачи не идват.', 'Ended; no new jobs come from it.'],
    },
  },
  'intake-forms': {
    name: ['Въпросници', 'Intake forms'],
    what: [
      'Въпросник за нов клиент, попълван в портала.',
      'A questionnaire for a new client, filled in on the portal.',
    ],
    screen: '/firm/intake',
    statuses: {
      draft: ['Подготвя се.', 'Being prepared.'],
      sent: ['Изпратен на клиента.', 'Sent to the client.'],
      submitted: ['Клиентът го попълни.', 'The client filled it in.'],
    },
  },
};
