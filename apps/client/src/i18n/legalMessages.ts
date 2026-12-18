/**
 * Text of the legal pages (V08): Terms, Privacy notice and Cookie notice, the "Legal" section of the account screen and
 * the footer of the web app. Merged into `messages` in messages.ts. `{version}` and `{date}` are put in by the screen.
 */
export const legalMessages = {
  bg: {
    'legal.terms': 'Общи условия',
    'legal.privacy': 'Уведомление за поверителност',
    'legal.cookies': 'Бележка за бисквитките',
    'legal.footer.cookies': 'Бисквитки',
    'legal.footer.label': 'Правна информация',
    'legal.account.title': 'Правна информация',
    'legal.account.intro':
      'Общите условия, уведомлението за поверителност и бележката за бисквитките.',
    'legal.version': 'Версия {version}',
    'legal.effective': 'в сила от {date}',
    'legal.draft': 'чернова, още не е в сила',
    'legal.loadFailed': 'Не успяхме да заредим текста.',
    'legal.back': 'Назад',
    'legal.notFound': 'Няма такъв документ.',
  },
  en: {
    'legal.terms': 'Terms of service',
    'legal.privacy': 'Privacy notice',
    'legal.cookies': 'Cookie notice',
    'legal.footer.cookies': 'Cookies',
    'legal.footer.label': 'Legal information',
    'legal.account.title': 'Legal',
    'legal.account.intro': 'The terms of service, the privacy notice and the cookie notice.',
    'legal.version': 'Version {version}',
    'legal.effective': 'in force from {date}',
    'legal.draft': 'draft, not in force yet',
    'legal.loadFailed': 'We could not load the text.',
    'legal.back': 'Back',
    'legal.notFound': 'There is no such document.',
  },
} as const;
