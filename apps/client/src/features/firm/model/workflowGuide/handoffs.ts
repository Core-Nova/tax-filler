import type { RecordType } from '@taxfiller/api-types';
import type { Copy } from './types';

/** One handoff: when something happens to a record of `from`, records of `to` are made or moved. */
export interface Handoff {
  from: RecordType;
  when: Copy;
  to: RecordType[];
  what: Copy;
  /** The automation trigger event that can run it; it runs as an automation when a rule on that event is on. */
  event?: string;
}

export const HANDOFFS: Handoff[] = [
  {
    from: 'aml-files',
    when: ['Проверките по ЗМИП са одобрени', 'The AML checks are approved'],
    to: ['proposals'],
    what: ['Офертата може да тръгне към клиента.', 'The proposal may go to the client.'],
  },
  {
    from: 'proposals',
    when: ['Клиентът подписва', 'The client signs'],
    to: ['clients', 'engagements', 'job-templates'],
    what: [
      'Клиентът става активен; създават се ангажиментите и повтарящата се работа.',
      'The client becomes active; the engagements and the recurring work are created.',
    ],
    event: 'proposal.signed',
  },
  {
    from: 'registrations',
    when: ['Вписването или удостоверението е факт', 'It is entered or issued'],
    to: ['jobs'],
    what: [
      'Избираш коя работа следва и задачите се създават, всяка веднъж.',
      'You choose the work that follows and its jobs are created, each once.',
    ],
  },
  {
    from: 'job-templates',
    when: ['Дойде срокът за нов период', 'A new period is due'],
    to: ['jobs', 'requests'],
    what: [
      'Създава се задачата за периода и искането за документи.',
      'The job of the period and its documents request are created.',
    ],
  },
  {
    from: 'requests',
    when: ['Всички документи са дошли', 'Every requested document has arrived'],
    to: ['jobs'],
    what: ['Изготвящият е уведомен и започва.', 'The preparer is notified and starts.'],
    event: 'request.completed',
  },
  {
    from: 'requests',
    when: ['Клиентът се бави', 'The client is slow to answer'],
    to: ['messages'],
    what: ['Клиентът получава напомняне.', 'The client is reminded.'],
    event: 'request.sent',
  },
  {
    from: 'files',
    when: ['Качен файл е разпознат', 'An uploaded file is recognised'],
    to: ['files'],
    what: [
      'Подрежда се по фирма, година и вид; останалите чакат в „За подреждане“.',
      'It is sorted by company, year and type; the rest wait in To sort.',
    ],
  },
  {
    from: 'jobs',
    when: ['Задачата смени статуса си', 'A job changes status'],
    to: ['jobs', 'approvals'],
    what: [
      'Проверяващият или клиентът е уведомен според новия статус.',
      'The reviewer or the client is notified, depending on the new status.',
    ],
    event: 'job.status_changed',
  },
  {
    from: 'approvals',
    when: ['Клиентът отговори', 'The client answers'],
    to: ['jobs', 'threads'],
    what: [
      'Одобрение движи задачата към „Готова за подаване“; въпрос отива в съобщенията.',
      'Approval moves the job to Ready to file; a question goes to Messages.',
    ],
    event: 'approval.answered',
  },
  {
    from: 'jobs',
    when: ['Подадена е', 'It is filed'],
    to: ['invoices'],
    what: [
      'Разписката отива при клиента; таксата влиза в следващата фактура.',
      'The receipt goes to the client; the fee goes on the next invoice.',
    ],
  },
  {
    from: 'timesheets',
    when: ['Седмицата е подадена или одобрена', 'The week is submitted or approved'],
    to: ['extra-work'],
    what: [
      'Партньорът е уведомен; допълнителните часове отиват в нефактурираната работа.',
      'The partner is notified; extra hours land in unbilled work.',
    ],
    event: 'timesheet.submitted',
  },
  {
    from: 'triage-items',
    when: ['Имейлът е обработен', 'An e-mail is handled'],
    to: ['tasks', 'threads', 'nra-letters', 'files'],
    what: [
      'Става задача, отговор, писмо от НАП или запазени прикачени файлове.',
      'It becomes a task, a reply, an NRA letter or saved attachments.',
    ],
  },
  {
    from: 'poas',
    when: [
      'Пълномощно или КЕП изтича до 21 дни',
      'A power of attorney or КЕП expires within 21 days',
    ],
    to: ['tasks'],
    what: ['Задача за водещия клиента.', 'A task for the client lead.'],
  },
  {
    from: 'absences',
    when: ['Отсъствието започва', 'An absence starts'],
    to: ['jobs', 'triage-items'],
    what: ['Работата и имейлите отиват при заместника.', 'Work and e-mails go to the cover.'],
  },
  {
    from: 'clients',
    when: ['Клиентът напуска', 'A client is offboarded'],
    to: ['tasks', 'poas', 'portal-access'],
    what: [
      'Задачи за предаването; приключването оттегля пълномощните и достъпа до портала.',
      'Handover tasks; closing revokes the powers of attorney and portal access.',
    ],
  },
];

/** What each trigger event of an automation rule means (work-service's closed list) and the kinds it touches. */
export const AUTOMATION_EVENTS: Record<string, { text: Copy; kinds: RecordType[] }> = {
  'job.status_changed': {
    text: ['Задача смени статуса си', 'A job changes status'],
    kinds: ['jobs'],
  },
  'job.assigned': { text: ['Задача получи отговорник', 'A job is assigned'], kinds: ['jobs'] },
  'request.sent': {
    text: ['Искане за документи е изпратено', 'A documents request is sent'],
    kinds: ['requests'],
  },
  'request.completed': {
    text: ['Искане за документи е изпълнено', 'A documents request is complete'],
    kinds: ['requests', 'jobs'],
  },
  'approval.requested': {
    text: ['Поискано е одобрение от клиента', 'A client approval is asked for'],
    kinds: ['approvals'],
  },
  'approval.answered': {
    text: ['Клиентът отговори на одобрение', 'The client answers an approval'],
    kinds: ['approvals', 'jobs'],
  },
  'timesheet.submitted': {
    text: ['Седмичен график е подаден', 'A timesheet is submitted'],
    kinds: ['timesheets'],
  },
  'timesheet.approved': {
    text: ['Седмичен график е одобрен', 'A timesheet is approved'],
    kinds: ['timesheets'],
  },
  'deadline.due_soon': {
    text: [
      'Наближава срок (7 дни и 1 ден преди датата)',
      'A deadline is near (7 days and 1 day before)',
    ],
    kinds: ['deadlines'],
  },
  'deadline.missed': {
    text: ['Срок мина, без да е спазен', 'A deadline has passed and is not met'],
    kinds: ['deadlines'],
  },
  'proposal.signed': {
    text: ['Оферта е подписана', 'A proposal is signed'],
    kinds: ['proposals', 'job-templates'],
  },
};

/** What each command of an automation rule does. */
export const AUTOMATION_COMMANDS: Record<string, Copy> = {
  'notify.requested': [
    'Уведомява изготвящия и проверяващия или контактите на клиента.',
    'Notifies the preparer and reviewer, or the client’s contacts.',
  ],
  'work.create_from_template': [
    'Създава работа по шаблон за клиента.',
    'Creates work from a template for the client.',
  ],
};
