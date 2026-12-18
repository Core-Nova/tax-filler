import type { RecordEnvelope, RecordType } from '@taxfiller/api-types';
import type { FieldSpec } from '../../records';

const label = (bg: string, en: string) => ({ bg, en });

/** The fields the phone shows for the record types it opens; others are listed from their own data, read-only. */
const KNOWN: Partial<Record<RecordType, FieldSpec[]>> = {
  jobs: [
    { key: 'title', label: label('Заглавие', 'Title'), kind: 'text' },
    { key: 'period', label: label('Период', 'Period'), kind: 'text' },
    { key: 'due', label: label('Срок', 'Due'), kind: 'date' },
    { key: 'budgetHours', label: label('Бюджет (часове)', 'Budget (hours)'), kind: 'number' },
    {
      key: 'spentHours',
      label: label('Отработени часове', 'Hours spent'),
      kind: 'number',
      readOnly: true,
    },
    { key: 'fee', label: label('Такса', 'Fee'), kind: 'money' },
    {
      key: 'budgetAmount',
      label: label('Бюджет (сума)', 'Budget (amount)'),
      kind: 'money',
    },
  ],
  clients: [
    { key: 'name', label: label('Име', 'Name'), kind: 'text' },
    { key: 'riskNote', label: label('Бележка за риск', 'Risk note'), kind: 'text' },
    {
      key: 'since',
      label: label('Клиент от година', 'Client since'),
      kind: 'number',
      readOnly: true,
    },
  ],
  entities: [
    { key: 'name', label: label('Име', 'Name'), kind: 'text' },
    { key: 'registerId', label: label('Номер в регистъра', 'Register number'), kind: 'text' },
    { key: 'yearEnd', label: label('Край на годината', 'Year end'), kind: 'text' },
  ],
  members: [{ key: 'team', label: label('Екип', 'Team'), kind: 'text' }],
  services: [
    { key: 'name', label: label('Име', 'Name'), kind: 'text' },
    { key: 'description', label: label('Описание', 'Description'), kind: 'text' },
    {
      key: 'recurrence',
      label: label('Повторение', 'Recurrence'),
      kind: 'enum',
      options: [
        { value: 'none', label: label('Еднократна', 'One-off') },
        { value: 'monthly', label: label('Месечна', 'Monthly') },
        { value: 'quarterly', label: label('Тримесечна', 'Quarterly') },
        { value: 'yearly', label: label('Годишна', 'Yearly') },
      ],
    },
  ],
  engagements: [
    { key: 'serviceKey', label: label('Услуга', 'Service'), kind: 'text', readOnly: true },
    { key: 'from', label: label('От', 'From'), kind: 'date' },
    { key: 'to', label: label('До', 'To'), kind: 'date' },
  ],
  proposals: [
    { key: 'title', label: label('Заглавие', 'Title'), kind: 'text' },
    { key: 'validUntil', label: label('Валидна до', 'Valid until'), kind: 'date' },
  ],
  poas: [
    { key: 'signedOn', label: label('Подписано на', 'Signed on'), kind: 'date' },
    { key: 'registeredOn', label: label('Вписано на', 'Registered on'), kind: 'date' },
    { key: 'expiresOn', label: label('Изтича на', 'Expires on'), kind: 'date' },
  ],
  keps: [
    { key: 'provider', label: label('Доставчик', 'Provider'), kind: 'text' },
    { key: 'expiresOn', label: label('Изтича на', 'Expires on'), kind: 'date' },
  ],
  files: [
    { key: 'name', label: label('Име на файла', 'File name'), kind: 'text' },
    { key: 'year', label: label('Година', 'Year'), kind: 'number' },
    { key: 'period', label: label('Период', 'Period'), kind: 'text' },
    { key: 'note', label: label('Бележка', 'Note'), kind: 'text' },
    {
      key: 'size',
      label: label('Размер (байтове)', 'Size (bytes)'),
      kind: 'number',
      readOnly: true,
    },
  ],
  'aml-files': [
    { key: 'note', label: label('Бележка', 'Note'), kind: 'text' },
    { key: 'rating', label: label('Риск', 'Risk rating'), kind: 'text', readOnly: true },
    {
      key: 'nextReview',
      label: label('Следващ преглед', 'Next review'),
      kind: 'date',
      readOnly: true,
    },
    {
      key: 'lastReview',
      label: label('Последен преглед', 'Last review'),
      kind: 'date',
      readOnly: true,
    },
  ],
  'intake-forms': [
    { key: 'templateKey', label: label('Образец', 'Form'), kind: 'text', readOnly: true },
  ],
  'extra-work': [
    { key: 'description', label: label('Описание', 'Description'), kind: 'text' },
    { key: 'workDate', label: label('Дата на работата', 'Work date'), kind: 'date' },
    { key: 'hours', label: label('Часове', 'Hours'), kind: 'text' },
    { key: 'amount', label: label('Сума', 'Amount'), kind: 'money' },
    { key: 'note', label: label('Бележка', 'Note'), kind: 'text' },
  ],
  'time-entries': [
    { key: 'date', label: label('Дата', 'Date'), kind: 'date' },
    { key: 'minutes', label: label('Минути', 'Minutes'), kind: 'number' },
    { key: 'note', label: label('Бележка', 'Note'), kind: 'text' },
  ],
  'nra-letters': [
    { key: 'title', label: label('Заглавие', 'Title'), kind: 'text' },
    { key: 'due', label: label('Срок за отговор', 'Reply due'), kind: 'date' },
    { key: 'nraReference', label: label('Номер в НАП', 'NRA reference'), kind: 'text' },
  ],
  deadlines: [
    { key: 'title', label: label('Заглавие', 'Title'), kind: 'text' },
    { key: 'due', label: label('Срок', 'Due'), kind: 'date' },
    {
      key: 'penaltyMax',
      label: label('Закъснение може да струва до', 'Late filing can cost up to'),
      kind: 'text',
      readOnly: true,
    },
    {
      key: 'penaltyCurrency',
      label: label('Валута на глобата', 'Fine currency'),
      kind: 'text',
      readOnly: true,
    },
    {
      key: 'penaltyRef',
      label: label('Основание за глобата', 'Legal basis of the fine'),
      kind: 'text',
      readOnly: true,
    },
    { key: 'riskScore', label: label('Риск', 'Risk score'), kind: 'text', readOnly: true },
  ],
  templates: [
    { key: 'name', label: label('Име', 'Name'), kind: 'text' },
    { key: 'subject', label: label('Тема', 'Subject'), kind: 'text' },
    { key: 'body', label: label('Текст', 'Text'), kind: 'text' },
  ],
  'triage-items': [
    { key: 'subject', label: label('Тема', 'Subject'), kind: 'text', readOnly: true },
    { key: 'fromAddress', label: label('От', 'From'), kind: 'text', readOnly: true },
    { key: 'receivedAt', label: label('Получено', 'Received'), kind: 'date', readOnly: true },
  ],
};

const SKIP = /(^id$|Id$|Ids$)/;

function generic(data: Record<string, unknown>): FieldSpec[] {
  return Object.entries(data)
    .filter(([key, value]) => !SKIP.test(key) && ['string', 'number'].includes(typeof value))
    .map(([key, value]) => ({
      key,
      label: label(key, key),
      kind: typeof value === 'number' ? ('number' as const) : ('text' as const),
      readOnly: true,
    }));
}

/** The fields of a record on its screen: the known list for its type, else its own scalar fields read-only. */
export function fieldsFor(type: RecordType, record: RecordEnvelope): FieldSpec[] {
  return KNOWN[type] ?? generic(record.data);
}

/** The record types the phone opens on its own screen (the ones its lists and the planner link to). */
export const OPENABLE: RecordType[] = [
  'clients',
  'entities',
  'contacts',
  'jobs',
  'requests',
  'invoices',
  'triage-items',
  'deadlines',
  'meetings',
  'absences',
  'members',
  'services',
  'engagements',
  'proposals',
  'poas',
  'keps',
  'files',
  'aml-files',
  'intake-forms',
  'extra-work',
  'time-entries',
  'nra-letters',
  'templates',
];

/** The route parameter as a record type, or undefined when the phone has no screen for it. */
export function openableType(value: string | undefined): RecordType | undefined {
  return OPENABLE.find((type) => type === value);
}
