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
    {
      // AF41: entered by a person (nothing computes it); prefills the SAF-T readiness check of the bridges card.
      key: 'sizeClass',
      label: label(
        'Размер на предприятието (чл. 19 от Закона за счетоводството)',
        'Size class (Accounting Act, art. 19)',
      ),
      kind: 'enum',
      options: [
        { value: '', label: label('Не е определен', 'Not set') },
        { value: 'micro', label: label('Микро', 'Micro') },
        { value: 'small', label: label('Малко', 'Small') },
        { value: 'medium', label: label('Средно', 'Medium') },
        { value: 'large', label: label('Голямо', 'Large') },
      ],
    },
    {
      key: 'sizeClassAsOf',
      label: label('Размерът е към (дата на баланса)', 'Size class as of (balance-sheet date)'),
      kind: 'date',
    },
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
    { key: 'holderName', label: label('Име на пълномощника', "Holder's name"), kind: 'text' },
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
  leads: [
    { key: 'name', label: label('Име', 'Name'), kind: 'text' },
    { key: 'contactName', label: label('Лице за контакт', 'Contact person'), kind: 'text' },
    { key: 'email', label: label('Имейл', 'E-mail'), kind: 'text' },
    { key: 'phone', label: label('Телефон', 'Phone'), kind: 'text' },
    { key: 'nextStepOn', label: label('Следваща стъпка на', 'Next step on'), kind: 'date' },
    { key: 'nextStep', label: label('Следваща стъпка', 'Next step'), kind: 'text' },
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
  /** `documents` and `followUps` have their own cards (model/registrations `panelFields`); the names here are for the history. */
  registrations: [
    { key: 'title', label: label('Заглавие', 'Title'), kind: 'text' },
    { key: 'eventDate', label: label('Начало на срока', 'Start of the term'), kind: 'date' },
    {
      key: 'channel',
      label: label('Как се подава', 'How it is filed'),
      kind: 'enum',
      options: [
        { value: 'electronic', label: label('Електронно', 'Electronically') },
        { value: 'paper', label: label('На хартия', 'On paper') },
      ],
    },
    { key: 'note', label: label('Бележка на кантората', 'Note of the firm'), kind: 'text' },
    { key: 'due', label: label('Подаване до', 'File by'), kind: 'date', readOnly: true },
    { key: 'fee', label: label('Държавна такса', 'State fee'), kind: 'money', readOnly: true },
    { key: 'signedOn', label: label('Подписано на', 'Signed on'), kind: 'date', readOnly: true },
    {
      key: 'incomingNumber',
      label: label('Входящ номер', 'Incoming number'),
      kind: 'text',
      readOnly: true,
    },
    { key: 'filedOn', label: label('Подадено на', 'Filed on'), kind: 'date', readOnly: true },
    {
      key: 'expectedOn',
      label: label('Очакван отговор', 'Expected answer'),
      kind: 'date',
      readOnly: true,
    },
    {
      key: 'instructionsDue',
      label: label('Срок по указанията', 'Instructions due'),
      kind: 'date',
      readOnly: true,
    },
    {
      key: 'enteredOn',
      label: label('Вписано или издадено на', 'Entered or issued on'),
      kind: 'date',
      readOnly: true,
    },
    {
      key: 'entryNumber',
      label: label('Номер на вписването', 'Entry number'),
      kind: 'text',
      readOnly: true,
    },
    { key: 'refusedOn', label: label('Отказано на', 'Refused on'), kind: 'date', readOnly: true },
    { key: 'documents', label: label('Документи', 'Documents'), kind: 'text', readOnly: true },
    {
      key: 'followUps',
      label: label('Работа след вписването', 'Work after the entry'),
      kind: 'text',
      readOnly: true,
    },
  ],
  deadlines: [
    { key: 'title', label: label('Заглавие', 'Title'), kind: 'text' },
    { key: 'due', label: label('Срок', 'Due'), kind: 'date' },
    {
      key: 'statutoryDue',
      label: label('Срок по закон (почивен ден)', 'Date in the act (a day off)'),
      kind: 'date',
      readOnly: true,
    },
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
