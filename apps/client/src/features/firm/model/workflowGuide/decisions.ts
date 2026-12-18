import type { Copy } from './types';

export interface Decision {
  key: string;
  title: Copy;
  why: Copy;
  /** The screen where it shows. */
  href: string;
}

/** The design decisions behind the firm workspace, each with the screen where it can be seen. */
export const DECISIONS: Decision[] = [
  {
    key: 'groups',
    title: ['Кантората води клиентски групи', 'The firm keeps client groups'],
    why: [
      'Един разговор, един портал и една фактура за семейство или собственик, с услуги по фирма.',
      'One conversation, one portal and one invoice per family or owner, with services per company.',
    ],
    href: '/firm/clients',
  },
  {
    key: 'status',
    title: [
      'Всеки запис има статус, следваща стъпка и история',
      'Every record has a status, a next step and a history',
    ],
    why: [
      'Нищо не се променя тихо; всеки вижда кой какво е движил и кога.',
      'Nothing changes silently; anyone can see who moved what and when.',
    ],
    href: '/firm/workflows',
  },
  {
    key: 'fourEyes',
    title: ['Четири очи при всяко подаване', 'Four eyes on every filing'],
    why: [
      'Проверяващият никога не е изготвящият; само единствен член одобрява своята работа и историята го казва.',
      'The reviewer is never the preparer; only a sole member approves their own work, and the history says so.',
    ],
    href: '/firm/pipelines',
  },
  {
    key: 'clientApproval',
    title: ['Одобрение от клиента преди подаване', 'Client approval before filing'],
    why: [
      'Клиентът вижда какво се подава от негово име.',
      'The client sees what is filed in their name.',
    ],
    href: '/firm/pipelines',
  },
  {
    key: 'locked',
    title: ['Някои записи са заключени нарочно', 'Some records are locked on purpose'],
    why: [
      'Издадени фактури, подписани оферти, осчетоводени файлове, подадена работа и бивши клиенти; панелът казва защо.',
      'Issued invoices, signed proposals, booked files, filed work and former clients; the panel says why.',
    ],
    href: '/firm/billing',
  },
  {
    key: 'cover',
    title: ['Отсъствието винаги има заместник', 'Absence always names a cover'],
    why: [
      'Работата и имейлите следват заместника сами.',
      'Work and e-mails follow the cover automatically.',
    ],
    href: '/firm/team',
  },
  {
    key: 'triage',
    title: [
      'Всеки имейл излиза с отговорник или изход',
      'Every e-mail leaves with an owner or a way out',
    ],
    why: ['Общата поща не става ничия работа.', 'Shared inboxes do not become nobody’s job.'],
    href: '/firm/inbox',
  },
  {
    key: 'aml',
    title: ['ЗМИП преди офертата', 'AML before the proposal'],
    why: [
      'Законово задължение; високият риск иска одобрение от партньор.',
      'A legal duty; high risk needs a partner’s approval.',
    ],
    href: '/firm/aml',
  },
  {
    key: 'sheet',
    title: ['Записите се отварят в страничен панел', 'Records open in a side sheet'],
    why: [
      'Детайли, коментари, история и „Как работи“, докато списъкът остава отзад.',
      'Details, Comments, History and How it works, while the list stays behind.',
    ],
    href: '/firm',
  },
  {
    key: 'onePrimary',
    title: ['Едно основно действие на област', 'One primary action per area'],
    why: [
      'Редовете имат второстепенни бутони; разрушителните са червени и искат потвърждение.',
      'Rows use secondary buttons; destructive ones are red and confirmed.',
    ],
    href: '/firm/team',
  },
  {
    key: 'phoneRead',
    title: ['На телефона: преглед, не настройка', 'On a phone: read, not set up'],
    why: [
      'Правилата и картата се виждат навсякъде; сложните настройки са на компютър.',
      'Rules and the map can be read anywhere; the heavy set-up stays on a computer.',
    ],
    href: '/firm/workflows',
  },
];
