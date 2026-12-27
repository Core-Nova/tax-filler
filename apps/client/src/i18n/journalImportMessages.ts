/**
 * Text of the journal import in the client file (AF41, features/firm, flag `firm.journal_import`): the account mapping,
 * the CSV upload with its preview, the confirm step and the earlier imports. Merged into `messages` in firmTables.ts.
 * Keys built at run time: `firm.journal.refuse.<code>`, `firm.journal.status.<status>`.
 */
export const journalImportMessages = {
  bg: {
    'firm.journal.card': 'Внос на дневник',
    'firm.journal.help':
      'Формат taxfiller.journal.v1: един ред за всяко счетоводно записване. Колони: entry_date (ГГГГ-ММ-ДД), document_number, debit_account, credit_account, amount, currency; по избор counterparty_eik и description. UTF-8, разделител запетая или точка и запетая, до 5 MB и 20 000 реда. Нищо не се записва, докато не го потвърдиш.',
    'firm.journal.map': 'Съответствие на сметките',
    'firm.journal.map.note':
      'Сметките на клиента от файла и сметките, в които се записват. Версия {version}.',
    'firm.journal.map.source': 'Сметка във файла',
    'firm.journal.map.target': 'Сметка за записване',
    'firm.journal.map.label': 'Бележка (по избор)',
    'firm.journal.map.add': 'Добави ред',
    'firm.journal.map.remove': 'Махни ред {n}',
    'firm.journal.map.save': 'Запази съответствието',
    'firm.journal.map.saved':
      'Съответствието е запазено. Прегледай файла отново, за да се приложи.',
    'firm.journal.map.empty': 'Още няма съответствие на сметки.',
    'firm.journal.map.incomplete': 'Всеки ред иска сметка във файла и сметка за записване.',
    'firm.journal.map.codeInvalid':
      'Сметките са букви, цифри, точка, тире или наклонена черта, до 32 знака.',
    'firm.journal.map.duplicate': 'Една сметка от файла може да е само на един ред.',
    'firm.journal.map.labelInvalid': 'Бележката е най-много 100 знака.',
    'firm.journal.map.changed':
      'Съответствието е променено от друг. Заредихме го наново; провери го и запази пак.',
    'firm.journal.pick': 'Избери CSV файл',
    'firm.journal.working': 'Файлът се чете…',
    'firm.journal.refused.type': 'Файлът трябва да е CSV (.csv).',
    'firm.journal.refused.size': 'Файлът е по-голям от 5 MB.',
    'firm.journal.refused.empty': 'Файлът е празен.',
    'firm.journal.issues': 'Файлът е отказан. Първите проблеми:',
    'firm.journal.preview': 'Преглед на внос',
    'firm.journal.preview.confirmedTitle': 'Потвърден внос',
    'firm.journal.preview.lines': '{count} реда, {accounts} сметки',
    'firm.journal.preview.range': 'Период: {from} до {to}',
    'firm.journal.preview.totals': 'Общо по валута: {totals}',
    'firm.journal.preview.expires': 'Прегледът важи до {date}.',
    'firm.journal.preview.confirmedAt': 'Потвърден на {date}.',
    'firm.journal.preview.unmapped': 'Сметки без съответствие ({count}): {accounts}',
    'firm.journal.preview.allMapped': 'Всички сметки имат съответствие.',
    'firm.journal.preview.addUnmapped': 'Добави ги в таблицата',
    'firm.journal.preview.added':
      'Добавени са в таблицата. Попълни сметките за записване и запази.',
    'firm.journal.confirm': 'Потвърди внос',
    'firm.journal.confirm.title': 'Да се запише ли този внос?',
    'firm.journal.confirm.message':
      'Редовете се записват със съответствието от прегледа. Потвърден внос не може да се промени или върне.',
    'firm.journal.confirm.yes': 'Да, запиши',
    'firm.journal.confirm.blocked': 'Потвърждаването чака съответствие за всички сметки.',
    'firm.journal.done': 'Вносът е записан.',
    'firm.journal.discard': 'Откажи прегледа',
    'firm.journal.discard.title': 'Да се откаже ли прегледът?',
    'firm.journal.discard.message': 'Прегледът се изтрива. Файлът може да се качи отново.',
    'firm.journal.discard.yes': 'Да, откажи',
    'firm.journal.close': 'Затвори',
    'firm.journal.list': 'Предишни внасяния',
    'firm.journal.list.none': 'Още няма внасяния.',
    'firm.journal.list.item': '{date}: {lines} реда',
    'firm.journal.list.open': 'Отвори {date}',
    'firm.journal.list.more': 'Още внасяния',
    'firm.journal.status.preview': 'Преглед',
    'firm.journal.status.confirmed': 'Потвърден',
    'firm.journal.lines': 'Редове на вноса',
    'firm.journal.lines.more': 'Още редове',
    'firm.journal.lines.line':
      'Ред {row} от файла: {date}, документ {document}, дебит {debit}, кредит {credit}, {amount} {currency}',
    'firm.journal.lines.mapped': 'записан като дебит {debit}, кредит {credit}',
    'firm.journal.lines.empty': 'Няма редове.',
    'firm.journal.off': 'Внасянето на дневник не е включено за кантората.',
    'firm.journal.refuse.not_found':
      'Не е намерено: внасянето е изтекло или е изтрито, или възможността не е включена.',
    'firm.journal.refuse.mapping_changed':
      'Съответствието е променено след прегледа. Откажи прегледа и качи файла отново.',
    'firm.journal.refuse.mapping_incomplete':
      'Има сметки без съответствие: {accounts}. Добави ги в таблицата, запази и прегледай файла отново.',
    'firm.journal.refuse.already_confirmed': 'Този внос вече е потвърден.',
    'firm.journal.refuse.already_imported':
      'Същият файл вече е внесен за този клиент. Нищо не е записано повторно.',
    'firm.journal.refuse.import_confirmed': 'Потвърден внос не може да се изтрие.',
    'firm.journal.refuse.file_too_large': 'Файлът е по-голям от 5 MB.',
    'firm.journal.refuse.unsupported_content_type': 'Файлът не е прието CSV.',
    'firm.journal.refuse.journal_invalid':
      'Файлът не отговаря на формата и е отказан като цяло. Нищо не е записано.',
  },
  en: {
    'firm.journal.card': 'Journal import',
    'firm.journal.help':
      'Layout taxfiller.journal.v1: one row per journal line. Columns: entry_date (YYYY-MM-DD), document_number, debit_account, credit_account, amount, currency; optional counterparty_eik and description. UTF-8, comma or semicolon, at most 5 MB and 20,000 rows. Nothing is booked until you confirm it.',
    'firm.journal.map': 'Account mapping',
    'firm.journal.map.note':
      "The client's accounts as the file names them, and the accounts they are booked to. Version {version}.",
    'firm.journal.map.source': 'Account in the file',
    'firm.journal.map.target': 'Account to book to',
    'firm.journal.map.label': 'Note (optional)',
    'firm.journal.map.add': 'Add a row',
    'firm.journal.map.remove': 'Remove row {n}',
    'firm.journal.map.save': 'Save the mapping',
    'firm.journal.map.saved': 'The mapping is saved. Preview the file again so that it applies.',
    'firm.journal.map.empty': 'There is no account mapping yet.',
    'firm.journal.map.incomplete':
      'Every row needs an account in the file and an account to book to.',
    'firm.journal.map.codeInvalid':
      'Accounts are letters, digits, dot, dash or slash, at most 32 characters.',
    'firm.journal.map.duplicate': 'An account of the file may be on one row only.',
    'firm.journal.map.labelInvalid': 'A note is at most 100 characters.',
    'firm.journal.map.changed':
      'Someone else changed the mapping. It is loaded again; check it and save once more.',
    'firm.journal.pick': 'Choose a CSV file',
    'firm.journal.working': 'Reading the file…',
    'firm.journal.refused.type': 'The file must be a CSV (.csv).',
    'firm.journal.refused.size': 'The file is larger than 5 MB.',
    'firm.journal.refused.empty': 'The file is empty.',
    'firm.journal.issues': 'The file was refused. The first problems:',
    'firm.journal.preview': 'Import preview',
    'firm.journal.preview.confirmedTitle': 'Confirmed import',
    'firm.journal.preview.lines': '{count} rows, {accounts} accounts',
    'firm.journal.preview.range': 'Period: {from} to {to}',
    'firm.journal.preview.totals': 'Total per currency: {totals}',
    'firm.journal.preview.expires': 'The preview is kept until {date}.',
    'firm.journal.preview.confirmedAt': 'Confirmed on {date}.',
    'firm.journal.preview.unmapped': 'Accounts without a mapping ({count}): {accounts}',
    'firm.journal.preview.allMapped': 'Every account is mapped.',
    'firm.journal.preview.addUnmapped': 'Add them to the table',
    'firm.journal.preview.added':
      'They are in the table. Fill in the accounts to book to and save.',
    'firm.journal.confirm': 'Confirm the import',
    'firm.journal.confirm.title': 'Book this import?',
    'firm.journal.confirm.message':
      'The rows are booked with the mapping of the preview. A confirmed import cannot be changed or undone.',
    'firm.journal.confirm.yes': 'Yes, book it',
    'firm.journal.confirm.blocked': 'Confirming waits until every account is mapped.',
    'firm.journal.done': 'The import is booked.',
    'firm.journal.discard': 'Discard the preview',
    'firm.journal.discard.title': 'Discard this preview?',
    'firm.journal.discard.message': 'The preview is deleted. The file can be uploaded again.',
    'firm.journal.discard.yes': 'Yes, discard',
    'firm.journal.close': 'Close',
    'firm.journal.list': 'Earlier imports',
    'firm.journal.list.none': 'There are no imports yet.',
    'firm.journal.list.item': '{date}: {lines} rows',
    'firm.journal.list.open': 'Open {date}',
    'firm.journal.list.more': 'More imports',
    'firm.journal.status.preview': 'Preview',
    'firm.journal.status.confirmed': 'Confirmed',
    'firm.journal.lines': 'Rows of the import',
    'firm.journal.lines.more': 'More rows',
    'firm.journal.lines.line':
      'File row {row}: {date}, document {document}, debit {debit}, credit {credit}, {amount} {currency}',
    'firm.journal.lines.mapped': 'booked as debit {debit}, credit {credit}',
    'firm.journal.lines.empty': 'There are no rows.',
    'firm.journal.off': 'Journal import is not switched on for the firm.',
    'firm.journal.refuse.not_found':
      'Not found: the import has expired or was deleted, or the feature is not switched on.',
    'firm.journal.refuse.mapping_changed':
      'The mapping changed after the preview. Discard the preview and upload the file again.',
    'firm.journal.refuse.mapping_incomplete':
      'Some accounts have no mapping: {accounts}. Add them to the table, save and preview the file again.',
    'firm.journal.refuse.already_confirmed': 'This import is already confirmed.',
    'firm.journal.refuse.already_imported':
      'The same file was already imported for this client. Nothing was booked again.',
    'firm.journal.refuse.import_confirmed': 'A confirmed import cannot be deleted.',
    'firm.journal.refuse.file_too_large': 'The file is larger than 5 MB.',
    'firm.journal.refuse.unsupported_content_type': 'The file is not accepted as a CSV.',
    'firm.journal.refuse.journal_invalid':
      'The file does not match the layout and was refused as a whole. Nothing was booked.',
  },
} as const;
