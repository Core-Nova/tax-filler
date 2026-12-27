/**
 * The roles screen (2026-12-22): what each firm role of the permission catalogue (contracts/permissions,
 * `firmRoles`) allows, grouped for people. The bundles come from `@taxfiller/authz`; this file holds only the
 * grouping and the Bulgarian and English copy. A firm permission the catalogue adds without a group here lands in
 * `other` (test/firmRoles.test.ts fails until it is placed).
 */
import type { FirmRoleName, Permission } from '@taxfiller/authz';
import type { FirmRoleMatrix } from '@taxfiller/api-types';

export type RoleMatrix = FirmRoleMatrix;
export type GroupCoverage = 'all' | 'some' | 'none';

type Copy = { bg: string; en: string };

/** Permission groups in the order of the matrix rows, each with the catalogue permissions it gathers. */
export const PERMISSION_GROUPS: readonly { key: string; permissions: readonly Permission[] }[] = [
  { key: 'firm', permissions: ['firm.read', 'firm.manage', 'audit.read.firm'] },
  { key: 'team', permissions: ['firm.members.manage'] },
  {
    key: 'clients',
    permissions: [
      'client.read',
      'client.write',
      'client.assign',
      'client.offboard',
      'client.restricted.read',
      'client.special.read',
    ],
  },
  { key: 'proposals', permissions: ['proposal.write', 'poa.write'] },
  { key: 'jobs', permissions: ['job.read', 'job.write', 'job.review', 'job.file'] },
  { key: 'meetings', permissions: ['meeting.write'] },
  { key: 'time', permissions: ['time.submit', 'time.approve'] },
  { key: 'invoices', permissions: ['invoice.read', 'invoice.issue', 'invoice.credit'] },
  { key: 'aml', permissions: ['aml.read', 'aml.write', 'aml.approve'] },
  {
    key: 'accounting',
    permissions: [
      'accounting.read',
      'accounting.write',
      'accounting.close',
      'accounting.payroll.read',
      'accounting.payroll.write',
      'accounting.payroll.close',
    ],
  },
  { key: 'mail', permissions: ['mail.read', 'mail.send', 'triage.manage', 'comment.write'] },
  { key: 'automations', permissions: ['automation.manage'] },
  { key: 'reports', permissions: ['report.read'] },
];

/** The group of permissions no group above names yet. */
export const OTHER_GROUP = 'other';

export const ROLE_COPY: Record<FirmRoleName, { label: Copy; description: Copy }> = {
  partner: {
    label: { bg: 'Съдружник', en: 'Partner' },
    description: {
      bg: 'Управлява кантората: всичко, включително фактуриране, одобрения и роли.',
      en: 'Runs the firm: everything, including billing, approvals and roles.',
    },
  },
  accountant: {
    label: { bg: 'Счетоводител', en: 'Accountant' },
    description: {
      bg: 'Подготвя и преглежда работата по клиентите, подава и пише на клиентите.',
      en: "Prepares and reviews clients' work, files it and talks to clients.",
    },
  },
  assistant: {
    label: { bg: 'Асистент', en: 'Assistant' },
    description: {
      bg: 'Събира документи, движи задачите и насрочва срещи.',
      en: 'Collects documents, keeps tasks moving and books meetings.',
    },
  },
  reception: {
    label: { bg: 'Рецепция', en: 'Reception' },
    description: {
      bg: 'Отговаря на общите пощи и телефона, насрочва срещи.',
      en: 'Answers the shared inboxes and the phone, books meetings.',
    },
  },
  'read-only': {
    label: { bg: 'Само за четене', en: 'Read-only' },
    description: {
      bg: 'Вижда клиенти, работа, фактури и справки; не променя нищо.',
      en: 'Reads clients, work, invoices and reports; changes nothing.',
    },
  },
};

export const GROUP_COPY: Record<string, Copy> = {
  firm: { bg: 'Кантора и настройки', en: 'Firm and settings' },
  team: { bg: 'Екип и роли', en: 'Team and roles' },
  clients: { bg: 'Клиенти', en: 'Clients' },
  proposals: { bg: 'Оферти и пълномощни', en: 'Proposals and powers of attorney' },
  jobs: { bg: 'Задачи и подаване', en: 'Jobs and filing' },
  meetings: { bg: 'Срещи', en: 'Meetings' },
  time: { bg: 'Отчитане на време', en: 'Time' },
  invoices: { bg: 'Фактури', en: 'Invoices' },
  aml: { bg: 'Мерки срещу изпирането на пари', en: 'Anti-money laundering' },
  accounting: { bg: 'Счетоводство, ДДС и заплати', en: 'Accounting, VAT and payroll' },
  mail: { bg: 'Поща и съобщения', en: 'Mail and messages' },
  automations: { bg: 'Автоматизации', en: 'Automations' },
  reports: { bg: 'Справки', en: 'Reports' },
  other: { bg: 'Други', en: 'Other' },
};

export const PERMISSION_COPY: Partial<Record<Permission, Copy>> = {
  'firm.read': {
    bg: 'Вижда кантората, екипа и отсъствията',
    en: 'See the firm, team and absences',
  },
  'firm.manage': { bg: 'Променя настройките на кантората', en: 'Change firm settings' },
  'audit.read.firm': { bg: 'Вижда дневника на достъпа', en: 'Read the access log' },
  'firm.members.manage': {
    bg: 'Кани, сменя ролите и деактивира колеги',
    en: 'Invite, change roles and deactivate members',
  },
  'client.read': { bg: 'Вижда клиентите', en: 'See clients' },
  'client.write': { bg: 'Създава и редактира клиенти', en: 'Create and edit clients' },
  'client.assign': {
    bg: 'Разпределя клиенти и ограничава достъпа',
    en: 'Assign clients and restrict access',
  },
  'client.offboard': { bg: 'Прекратява и връща клиенти', en: 'Offboard or take back clients' },
  'client.restricted.read': {
    bg: 'Вижда ограничени клиенти',
    en: 'See restricted clients',
  },
  'client.special.read': {
    bg: 'Отваря документи за здраве и нарушения на клиенти',
    en: "Open clients' papers about health and offences",
  },
  'proposal.write': { bg: 'Изготвя и изпраща оферти', en: 'Draft and send proposals' },
  'poa.write': { bg: 'Води пълномощни и КЕП', en: 'Record powers of attorney and KEP' },
  'job.read': { bg: 'Вижда задачите и сроковете', en: 'See jobs and deadlines' },
  'job.write': { bg: 'Работи по задачи и заявки', en: 'Work on jobs and requests' },
  'job.review': { bg: 'Преглежда и одобрява задачи', en: 'Review and approve jobs' },
  'job.file': { bg: 'Отбелязва подаване в НАП', en: 'Record a job as filed with the NRA' },
  'meeting.write': { bg: 'Насрочва и мести срещи', en: 'Book and move meetings' },
  'time.submit': { bg: 'Отчита собственото си време', en: 'Record and submit own time' },
  'time.approve': { bg: 'Одобрява отчетите на колеги', en: "Approve colleagues' timesheets" },
  'invoice.read': { bg: 'Вижда фактури и плащания', en: 'See invoices and payments' },
  'invoice.issue': { bg: 'Издава фактури и напомняния', en: 'Issue invoices and reminders' },
  'invoice.credit': { bg: 'Издава кредитни известия', en: 'Issue credit notes' },
  'aml.read': { bg: 'Вижда досиетата по ЗМИП', en: 'See AML files' },
  'aml.write': { bg: 'Попълва досиета по ЗМИП', en: 'Fill in AML files' },
  'aml.approve': { bg: 'Одобрява високорискови клиенти', en: 'Approve high-risk clients' },
  'accounting.read': {
    bg: 'Вижда дневниците и декларациите по ДДС',
    en: 'See VAT ledgers and returns',
  },
  'accounting.write': {
    bg: 'Въвежда записи в дневниците по ДДС',
    en: 'Enter records in the VAT ledgers',
  },
  'accounting.close': {
    bg: 'Одобрява, приключва и отваря отново месец по ДДС',
    en: 'Approve, close and reopen a VAT month',
  },
  'accounting.payroll.read': {
    bg: 'Вижда служителите, заплатите и фишовете на клиентите',
    en: "See clients' employees, salaries and payslips",
  },
  'accounting.payroll.write': {
    bg: 'Въвежда служители, договори, отсъствия и данни за месеца',
    en: 'Enter employees, contracts, absences and the data of a month',
  },
  'accounting.payroll.close': {
    bg: 'Одобрява, приключва и отваря отново месец по заплати',
    en: 'Approve, close and reopen a payroll month',
  },
  'mail.read': { bg: 'Чете общите пощи', en: 'Read shared inboxes' },
  'mail.send': { bg: 'Пише на клиенти от името на кантората', en: 'Write to clients for the firm' },
  'triage.manage': { bg: 'Разпределя входящите', en: 'Sort incoming items' },
  'comment.write': { bg: 'Коментира и споменава колеги', en: 'Comment and mention colleagues' },
  'automation.manage': { bg: 'Създава и спира автоматизации', en: 'Create and pause automations' },
  'report.read': { bg: 'Вижда справки и натовареност', en: 'See reports and workload' },
};
