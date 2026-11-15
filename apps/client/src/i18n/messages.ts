/**
 * Interface text. Bulgarian is the primary language and is written first, not translated.
 * Keys follow the design document, tab "UI 6 · Copy". Question text is not here: it comes
 * from the server with each question.
 */
export const messages = {
  bg: {
    'app.name': 'Данък',
    'common.continue': 'Продължи',
    'common.back': 'Назад',
    'common.tryAgain': 'Опитай отново',
    'common.loading': 'Зареждане',
    'welcome.title': 'Данъчната ти декларация, без главоболие',
    'welcome.line1': 'Отговаряш на няколко въпроса с бутони.',
    'welcome.line2': 'Снимаш или качваш документите си.',
    'welcome.line3': 'Ние подготвяме декларацията.',
    'welcome.signIn': 'Вход',
    'welcome.signUp': 'Създай профил',
    'signUp.title': 'Създай профил',
    'signUp.email': 'Имейл',
    'signUp.password': 'Парола',
    'signUp.passwordHint': 'Поне 10 знака. Дълга фраза е по-добра от сложна парола.',
    'signUp.submit': 'Създай профил',
    'signUp.haveAccount': 'Вече имам профил',
    'signUp.sentTitle': 'Провери имейла си',
    'signUp.sentBody': 'Изпратихме връзка за потвърждение. Отвори я, за да продължиш.',
    'verify.working': 'Потвърждаваме имейла ти',
    'verify.doneTitle': 'Имейлът е потвърден',
    'verify.doneBody': 'Вече можеш да влезеш.',
    'verify.failedTitle': 'Връзката вече не е валидна',
    'verify.failedBody': 'Създай профил отново, за да получиш нова връзка.',
    'home.title': 'Здравей',
    'home.signedInAs': 'Влязъл си с профил',
    'home.role': 'Роля',
    'home.role.TAX_USER': 'Данъчно задължено лице',
    'home.role.ACCOUNTANT': 'Счетоводител',
    'home.role.ADMIN': 'Администратор',
    'home.role.SUPPORT': 'Поддръжка',
    'home.next': 'Въпросникът идва скоро.',
    'home.signOut': 'Изход',
    'error.weak_password': 'Избери по-дълга или по-необичайна парола.',
    'error.validation_failed': 'Провери имейла и паролата.',
    'error.invalid_or_expired_link': 'Връзката вече не е валидна.',
    'error.network': 'Няма връзка. Опитай отново.',
    'error.generic': 'Нещо се обърка. Опитай отново.',
    'lang.switch': 'English',
  },
  en: {
    'app.name': 'Danak',
    'common.continue': 'Continue',
    'common.back': 'Back',
    'common.tryAgain': 'Try again',
    'common.loading': 'Loading',
    'welcome.title': 'Your tax return, without the headache',
    'welcome.line1': 'Answer a few questions with buttons.',
    'welcome.line2': 'Photograph or upload your documents.',
    'welcome.line3': 'We prepare the return.',
    'welcome.signIn': 'Sign in',
    'welcome.signUp': 'Create account',
    'signUp.title': 'Create account',
    'signUp.email': 'Email',
    'signUp.password': 'Password',
    'signUp.passwordHint': 'At least 10 characters. A long phrase beats a complex password.',
    'signUp.submit': 'Create account',
    'signUp.haveAccount': 'I already have an account',
    'signUp.sentTitle': 'Check your email',
    'signUp.sentBody': 'We sent a confirmation link. Open it to continue.',
    'verify.working': 'Confirming your email',
    'verify.doneTitle': 'Email confirmed',
    'verify.doneBody': 'You can sign in now.',
    'verify.failedTitle': 'This link is no longer valid',
    'verify.failedBody': 'Create the account again to get a new link.',
    'home.title': 'Hello',
    'home.signedInAs': 'You are signed in as',
    'home.role': 'Role',
    'home.role.TAX_USER': 'Taxpayer',
    'home.role.ACCOUNTANT': 'Accountant',
    'home.role.ADMIN': 'Administrator',
    'home.role.SUPPORT': 'Support',
    'home.next': 'The questionnaire is coming soon.',
    'home.signOut': 'Sign out',
    'error.weak_password': 'Choose a longer or less common password.',
    'error.validation_failed': 'Check the email and the password.',
    'error.invalid_or_expired_link': 'This link is no longer valid.',
    'error.network': 'No connection. Try again.',
    'error.generic': 'Something went wrong. Try again.',
    'lang.switch': 'Български',
  },
} as const;

export type Language = keyof typeof messages;
export type MessageKey = keyof (typeof messages)['bg'];

export function translate(lang: Language, key: MessageKey): string {
  return messages[lang][key];
}

/** Text for a problem code from the API; falls back to a generic line. */
export function errorText(lang: Language, code: string | undefined): string {
  const key = `error.${code ?? 'generic'}`;
  const table = messages[lang] as Record<string, string>;
  return table[key] ?? table['error.generic']!;
}
