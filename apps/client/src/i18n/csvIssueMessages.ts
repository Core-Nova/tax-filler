/**
 * What is wrong in a refused CSV file, in words (the trades of a broker, K19; the journal, AF41). document-service sends
 * a row, a column and a code (`docscan.pipeline.brokercsv`, `docscan.firm.journal_csv`), never the text of a cell; a
 * test keeps the codes here complete. Column names stay as the file has them. Merged into `messages` through csvTables.ts.
 * Keys built at run time: `csv.issue.<code>`.
 */
export const csvIssueMessages = {
  bg: {
    'csv.issue.at.file': 'Целият файл: {what}',
    'csv.issue.at.row': 'Ред {row}: {what}',
    'csv.issue.at.cell': 'Ред {row}, колона {column}: {what}',
    'csv.issue.unknown': 'стойността не може да се прочете',
    'csv.issue.file_too_large': 'файлът е твърде голям',
    'csv.issue.encoding_not_utf8': 'файлът не е записан като UTF-8',
    'csv.issue.binary_content': 'това не е текстов CSV файл',
    'csv.issue.empty_file': 'файлът е празен',
    'csv.issue.no_rows': 'има само заглавия, няма нито един ред с данни',
    'csv.issue.malformed_csv': 'кавичките или разделителите не са затворени правилно',
    'csv.issue.ambiguous_delimiter':
      'в заглавията има и запетая, и точка и запетая; остави само едното',
    'csv.issue.unknown_delimiter':
      'колоните трябва да са разделени със запетая или точка и запетая',
    'csv.issue.too_many_rows': 'редовете са твърде много; раздели файла',
    'csv.issue.too_many_columns': 'колоните са твърде много',
    'csv.issue.unknown_column': 'има колона, която не е от формата',
    'csv.issue.duplicate_column': 'една и съща колона се повтаря',
    'csv.issue.missing_column': 'тази задължителна колона липсва',
    'csv.issue.wrong_cell_count': 'броят на клетките е различен от броя на колоните',
    'csv.issue.required': 'липсва задължителна стойност',
    'csv.issue.too_long': 'текстът е твърде дълъг',
    'csv.issue.formula_or_control_character':
      'текстът не може да започва като формула (=, +, -, @)',
    'csv.issue.invalid_isin': 'ISIN кодът не е верен',
    'csv.issue.invalid_date': 'датата се пише ГГГГ-ММ-ДД, например 2026-03-31',
    'csv.issue.date_out_of_range': 'годината трябва да е между 2000 и 2100',
    'csv.issue.invalid_amount':
      'сумата се пише с точка, без интервали и без знак, например 1234.56',
    'csv.issue.zero_amount': 'сумата трябва да е над нула',
    'csv.issue.invalid_choice': 'стойността не е от позволените',
    'csv.issue.invalid_currency': 'валутата е три главни латински букви, например EUR',
    'csv.issue.mixed_currencies': 'във файла може да има само една валута',
    'csv.issue.invalid_account':
      'сметката е от латински букви, цифри, точка, тире или наклонена черта, до 32 знака',
    'csv.issue.same_account': 'дебитът и кредитът са една и съща сметка',
    'csv.issue.invalid_eik': 'ЕИК не е верен',
  },
  en: {
    'csv.issue.at.file': 'The whole file: {what}',
    'csv.issue.at.row': 'Row {row}: {what}',
    'csv.issue.at.cell': 'Row {row}, column {column}: {what}',
    'csv.issue.unknown': 'the value cannot be read',
    'csv.issue.file_too_large': 'the file is too large',
    'csv.issue.encoding_not_utf8': 'the file is not saved as UTF-8',
    'csv.issue.binary_content': 'this is not a CSV text file',
    'csv.issue.empty_file': 'the file is empty',
    'csv.issue.no_rows': 'there are only headings and no row with data',
    'csv.issue.malformed_csv': 'the quotes or separators are not closed properly',
    'csv.issue.ambiguous_delimiter':
      'the headings hold both a comma and a semicolon; keep only one',
    'csv.issue.unknown_delimiter': 'the columns must be separated by a comma or a semicolon',
    'csv.issue.too_many_rows': 'there are too many rows; split the file',
    'csv.issue.too_many_columns': 'there are too many columns',
    'csv.issue.unknown_column': 'there is a column that the format does not have',
    'csv.issue.duplicate_column': 'the same column appears twice',
    'csv.issue.missing_column': 'this required column is missing',
    'csv.issue.wrong_cell_count': 'the number of cells differs from the number of columns',
    'csv.issue.required': 'a required value is missing',
    'csv.issue.too_long': 'the text is too long',
    'csv.issue.formula_or_control_character': 'the text cannot start like a formula (=, +, -, @)',
    'csv.issue.invalid_isin': 'the ISIN code is not valid',
    'csv.issue.invalid_date': 'write the date as YYYY-MM-DD, for example 2026-03-31',
    'csv.issue.date_out_of_range': 'the year must be between 2000 and 2100',
    'csv.issue.invalid_amount':
      'write the amount with a point, no spaces and no sign, for example 1234.56',
    'csv.issue.zero_amount': 'the amount must be above zero',
    'csv.issue.invalid_choice': 'the value is not one of those allowed',
    'csv.issue.invalid_currency': 'the currency is three capital Latin letters, for example EUR',
    'csv.issue.mixed_currencies': 'a file can hold only one currency',
    'csv.issue.invalid_account':
      'an account is Latin letters, digits, a point, a dash or a slash, up to 32 characters',
    'csv.issue.same_account': 'the debit and the credit are the same account',
    'csv.issue.invalid_eik': 'the company number (EIK) is not valid',
  },
} as const;
