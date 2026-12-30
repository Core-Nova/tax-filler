/**
 * Text of the broker CSV card on the documents screen (K19, flag `documents.broker_csv`). Merged into `messages` in
 * messages.ts. The tone is "ти", plain and calm; no exclamation marks. Column names stay as the file has them; the problems of a refused
 * file are in csvIssueMessages.ts.
 * Drafts pending native review.
 */
export const brokerCsvMessages = {
  bg: {
    'documents.brokerCsv.title': 'Сделки от брокер (CSV файл)',
    'documents.brokerCsv.intro':
      'Ако си продавал акции, дялове от фондове, облигации, криптовалута или валута, можеш да добавиш всички сделки наведнъж с един CSV файл. Форматът е наш, не на брокера: свали шаблона, пренеси в него сделките от отчета на брокера (по един ред на продажба) и качи файла. Всеки ред става отделен документ „отчет от брокер“.',
    'documents.brokerCsv.guide': 'Как се попълва файлът',
    'documents.brokerCsv.guideHide': 'Скрий обяснението',
    'documents.brokerCsv.required': 'Задължителни колони',
    'documents.brokerCsv.optional': 'По желание',
    'documents.brokerCsv.column.trade_date': 'дата на сделката, ГГГГ-ММ-ДД',
    'documents.brokerCsv.column.instrument': 'име на актива',
    'documents.brokerCsv.column.asset_kind':
      'вид: shares (акции и дялове), government_bonds (държавни облигации), bonds (други облигации), derivatives (деривати), crypto (криптовалута), forex (валута) или other (друго)',
    'documents.brokerCsv.column.currency': 'валута с три главни букви, например EUR',
    'documents.brokerCsv.column.proceeds': 'продажна цена',
    'documents.brokerCsv.column.cost': 'цена на придобиване',
    'documents.brokerCsv.column.isin': 'международен код на ценната книга',
    'documents.brokerCsv.column.venue': 'борса',
    'documents.brokerCsv.column.regulated_market':
      'регулиран пазар или пазар за растеж: yes (да) или no (не)',
    'documents.brokerCsv.column.income_code': 'код на дохода: 508, 5082 или 509',
    'documents.brokerCsv.amounts':
      'Сумите са с точка, без интервали и без знак (1234.56). Впиши ги в евро по курса на БНБ за деня на сделката: тук нищо не се превалутира и печалба не се смята, преди да провериш.',
    'documents.brokerCsv.template': 'Свали шаблона (само заглавията на колоните)',
    'documents.brokerCsv.pick': 'Избери CSV файл',
    'documents.brokerCsv.working': 'Чете се…',
    'documents.brokerCsv.imported':
      'Прочетени сделки: {count}. Виж ги в списъка по-долу и ги потвърди.',
    'documents.brokerCsv.again':
      'Този файл вече е качен ({count} сделки): нищо не е добавено втори път.',
    'documents.brokerCsv.confirmAll': 'Потвърди всички ({count})',
    'documents.brokerCsv.confirmed': 'Потвърдени сделки: {count}.',
    'documents.brokerCsv.partly':
      'Потвърдени: {confirmed}. Не са потвърдени: {refused}. Провери ги една по една в списъка по-долу.',
    'documents.brokerCsv.waiting':
      'Потвърдени: {confirmed}. Още {waiting} се подготвят: опитай пак след малко.',
    'documents.brokerCsv.confirmFailed': 'Сделките не можаха да се потвърдят. Опитай пак.',
    'documents.brokerCsv.refused': 'Файлът не е приет. Поправи тези редове и го качи пак:',
    'documents.brokerCsv.failed': 'Файлът не можа да се качи. Опитай пак.',
    'documents.brokerCsv.tooLarge': 'Файлът е по-голям от 2 MB.',
    'documents.brokerCsv.file.type': 'Избери файл с разширение .csv.',
    'documents.brokerCsv.file.size': 'Файлът е по-голям от 2 MB.',
    'documents.brokerCsv.file.empty': 'Файлът е празен.',
    'documents.brokerCsv.templateFailed': 'Шаблонът не можа да се свали. Опитай пак.',
  },
  en: {
    'documents.brokerCsv.title': 'Trades from a broker (CSV file)',
    'documents.brokerCsv.intro':
      'If you sold shares, fund units, bonds, crypto or currency, you can add all the trades at once with one CSV file. The layout is ours, not the broker’s: download the template, copy the trades from the broker’s statement into it (one row per sale) and upload the file. Each row becomes its own “broker statement” document.',
    'documents.brokerCsv.guide': 'How to fill in the file',
    'documents.brokerCsv.guideHide': 'Hide the explanation',
    'documents.brokerCsv.required': 'Required columns',
    'documents.brokerCsv.optional': 'Optional',
    'documents.brokerCsv.column.trade_date': 'date of the trade, YYYY-MM-DD',
    'documents.brokerCsv.column.instrument': 'name of the asset',
    'documents.brokerCsv.column.asset_kind':
      'kind: shares, government_bonds, bonds, derivatives, crypto, forex (currency) or other',
    'documents.brokerCsv.column.currency': 'three capital letters, for example EUR',
    'documents.brokerCsv.column.proceeds': 'sale price',
    'documents.brokerCsv.column.cost': 'acquisition price',
    'documents.brokerCsv.column.isin': 'international code of the security',
    'documents.brokerCsv.column.venue': 'exchange',
    'documents.brokerCsv.column.regulated_market': 'regulated or growth market: yes or no',
    'documents.brokerCsv.column.income_code': '508, 5082 or 509',
    'documents.brokerCsv.amounts':
      'Amounts use a point, no spaces and no sign (1234.56). Enter them in euro at the BNB rate of the trade date: nothing is converted here and no gain is worked out before you check.',
    'documents.brokerCsv.template': 'Download the template (column names only)',
    'documents.brokerCsv.pick': 'Choose a CSV file',
    'documents.brokerCsv.working': 'Reading…',
    'documents.brokerCsv.imported':
      'Trades read: {count}. See them in the list below and confirm them.',
    'documents.brokerCsv.again':
      'This file was uploaded before ({count} trades): nothing was added twice.',
    'documents.brokerCsv.confirmAll': 'Confirm all ({count})',
    'documents.brokerCsv.confirmed': 'Trades confirmed: {count}.',
    'documents.brokerCsv.partly':
      'Confirmed: {confirmed}. Not confirmed: {refused}. Check those one by one in the list below.',
    'documents.brokerCsv.waiting':
      'Confirmed: {confirmed}. {waiting} more are still being prepared: try again in a moment.',
    'documents.brokerCsv.confirmFailed': 'The trades could not be confirmed. Please try again.',
    'documents.brokerCsv.refused':
      'The file was not accepted. Fix these lines and upload it again:',
    'documents.brokerCsv.failed': 'The file could not be uploaded. Please try again.',
    'documents.brokerCsv.tooLarge': 'The file is larger than 2 MB.',
    'documents.brokerCsv.file.type': 'Choose a file ending in .csv.',
    'documents.brokerCsv.file.size': 'The file is larger than 2 MB.',
    'documents.brokerCsv.file.empty': 'The file is empty.',
    'documents.brokerCsv.templateFailed': 'The template could not be downloaded. Please try again.',
  },
} as const;
