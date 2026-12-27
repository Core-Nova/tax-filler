import type { DocumentTypeInfo, DocumentTypesPage } from '@taxfiller/api-types';

/** A small registry of document types in the shape of `GET /api/v1/document-types`; invented texts, no real data. */

export const typeInfo = (over: Partial<DocumentTypeInfo> = {}): DocumentTypeInfo => ({
  docType: 'invoice',
  title: { bg: 'Фактура', en: 'Invoice' },
  help: { bg: 'Документ за продажба.', en: 'Paper of a sale.' },
  group: 'purchases_sales',
  use: 'data',
  sensitivity: 'business',
  retention: { years: 11, verify: true, basis: ['DOPK-38-1-3'] },
  kinds: ['purchase_invoices', 'sales_invoices'],
  feeds: { services: ['vat_monthly', 'bookkeeping_monthly'], forms: [] },
  state: 'scanned',
  verify: false,
  aliases: [],
  ...over,
});

export const typesPage: DocumentTypesPage = {
  country: 'BG',
  version: 1,
  groups: [
    { key: 'personal_income', title: { bg: 'Доходи', en: 'Income' } },
    { key: 'purchases_sales', title: { bg: 'Покупки и продажби', en: 'Purchases and sales' } },
    { key: 'payroll_personnel', title: { bg: 'Заплати', en: 'Payroll' } },
    { key: 'empty', title: { bg: 'Празна', en: 'Empty' } },
  ],
  items: [
    typeInfo({
      docType: 'sb_45_1',
      title: { bg: 'Бележка по чл. 45, ал. 1', en: 'Employer certificate' },
      help: { bg: 'Годишен доход от заплата.', en: 'Salary of the year.' },
      group: 'personal_income',
      sensitivity: 'personal',
      kinds: ['other'],
      feeds: { services: [], forms: ['2001-1'] },
    }),
    typeInfo({
      docType: 'rent_receipt',
      title: { bg: 'Разписка за наем', en: 'Rent receipt' },
      help: { bg: 'Получена сума за наем.', en: 'Rent received.' },
      group: 'personal_income',
      sensitivity: 'personal',
      kinds: ['other'],
      feeds: { services: ['rental_income_return'], forms: ['2001-4'] },
      state: 'listed',
    }),
    typeInfo(),
    typeInfo({
      docType: 'payroll',
      title: { bg: 'Ведомост', en: 'Payroll sheet' },
      help: { bg: 'Заплати за месеца.', en: 'Pay of the month.' },
      group: 'payroll_personnel',
      sensitivity: 'third_party',
      kinds: ['payroll'],
      feeds: { services: ['payroll'], forms: [] },
      aliases: ['payroll_sheet'],
    }),
    typeInfo({
      docType: 'sick_note',
      title: { bg: 'Болничен лист', en: 'Sick note' },
      help: { bg: 'Отсъствие по болест.', en: 'Absence from work.' },
      group: 'payroll_personnel',
      sensitivity: 'special',
      retention: { years: null, verify: true, basis: [] },
      kinds: ['payroll'],
      feeds: { services: ['sick_leave_processing'], forms: [] },
    }),
  ],
};
