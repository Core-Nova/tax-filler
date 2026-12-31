/**
 * Text of the legal pages (V08): Terms, Privacy notice and Cookie notice, the "Legal" section of the account screen and
 * the footer of the web app. Merged into `messages` in messages.ts. `{version}` and `{date}` are put in by the screen.
 */
export const legalMessages = {
  bg: {
    'legal.terms': 'Общи условия',
    'legal.privacy': 'Уведомление за поверителност',
    'legal.cookies': 'Бележка за бисквитките',
    'legal.accountantTerms': 'Условия за счетоводители',
    'legal.dpa': 'Споразумение за обработване на лични данни',
    'legal.footer.cookies': 'Бисквитки',
    'legal.footer.label': 'Правна информация',
    'legal.account.title': 'Правна информация',
    'legal.account.intro':
      'Общите условия, уведомлението за поверителност, бележката за бисквитките и документите за счетоводители.',
    'legal.version': 'Версия {version}',
    'legal.effective': 'в сила от {date}',
    'legal.draft': 'чернова, още не е в сила',
    'legal.loadFailed': 'Не успяхме да заредим текста.',
    'legal.back': 'Назад',
    'legal.notFound': 'Няма такъв документ.',
    'legal.print': 'Отпечатай',
    'legal.save': 'Запази като файл',
    'legal.share': 'Сподели или запази',
    'legal.saved': 'Текстът е запазен.',
    'legal.shared': 'Текстът е изпратен към избраното приложение.',
    'legal.actions.label': 'Запазване и печат на текста',
  },
  en: {
    'legal.terms': 'Terms of service',
    'legal.privacy': 'Privacy notice',
    'legal.cookies': 'Cookie notice',
    'legal.accountantTerms': 'Accountant terms',
    'legal.dpa': 'Data processing addendum',
    'legal.footer.cookies': 'Cookies',
    'legal.footer.label': 'Legal information',
    'legal.account.title': 'Legal',
    'legal.account.intro':
      'The terms of service, the privacy notice, the cookie notice and the documents for accountants.',
    'legal.version': 'Version {version}',
    'legal.effective': 'in force from {date}',
    'legal.draft': 'draft, not in force yet',
    'legal.loadFailed': 'We could not load the text.',
    'legal.back': 'Back',
    'legal.notFound': 'There is no such document.',
    'legal.print': 'Print',
    'legal.save': 'Save as a file',
    'legal.share': 'Share or save',
    'legal.saved': 'The text was saved.',
    'legal.shared': 'The text was sent to the app you chose.',
    'legal.actions.label': 'Save or print the text',
  },
} as const;
