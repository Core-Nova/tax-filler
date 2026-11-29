/**
 * Text of the account and privacy screen: signed-in devices, "Download my data" and "Delete my
 * account", plus the farewell screen. Merged into `messages` in messages.ts. `{name}` marks a value
 * the screen puts in. The tone is "ти", plain and calm; no exclamation marks.
 */
export const accountMessages = {
  bg: {
    'home.account': 'Профил и поверителност',
    'account.title': 'Профил и поверителност',
    'account.home': 'Към началото',
    'account.sessions.title': 'Къде си влязъл',
    'account.sessions.intro':
      'Това са устройствата, на които профилът ти е отворен. Ако не познаваш някое, излез от него.',
    'account.sessions.loadFailed': 'Не успяхме да заредим устройствата.',
    'account.sessions.none': 'Няма отворени устройства.',
    'account.session.current': 'Това устройство',
    'account.session.unknown': 'Неизвестно устройство',
    'account.session.lastUsed': 'Последно използвано: {when}',
    'account.session.signOut': 'Излез',
    'account.session.signOutLabel': 'Излез от {device}',
    'account.session.endedNote': 'Излязохме от това устройство.',
    'account.signOutEverywhere': 'Излез от всички устройства',
    'account.signOutEverywhereNote': 'Ще излезеш и от това устройство.',
    'account.export.title': 'Твоите данни',
    'account.export.body':
      'Можеш да свалиш всичко, което пазим за теб, в един файл (JSON): профила, декларациите и отговорите, личните данни, документите, подготвените декларации и съобщенията. Връзките към документите във файла работят 15 минути. Данните могат да се свалят до 3 пъти на час.',
    'account.export.button': 'Свали моите данни',
    'account.export.working': 'Събираме данните ти',
    'account.export.done': 'Свалихме файла „{file}“.',
    'account.export.shared': 'Файлът „{file}“ е готов. Избери къде да го запазиш.',
    'account.export.partial':
      'Не успяхме да съберем всичко (липсва: {parts}). Нищо не е свалено. Опитай отново след малко.',
    'account.export.part.identity': 'профил',
    'account.export.part.filing': 'декларации',
    'account.export.part.documents': 'документи',
    'account.export.part.submission': 'подготвени декларации',
    'account.export.part.notifications': 'съобщения',
    'account.delete.title': 'Изтриване на профила',
    'account.delete.intro':
      'Ако изтриеш профила си, изтриваме завинаги: профила и входа ти, декларациите и отговорите ти, личните ти данни, качените документи, подготвените декларации и историята на съобщенията. Това не може да се върне.',
    'account.delete.hint': 'Ако искаш да запазиш данните си, първо ги свали.',
    'account.delete.start': 'Изтрий профила ми',
    'account.delete.passwordLabel': 'Паролата ти',
    'account.delete.passwordHint': 'Пишеш я отново, за да сме сигурни, че си ти.',
    'account.delete.confirm': 'Да, изтрий завинаги',
    'account.delete.cancel': 'Не, запази профила',
    'account.deleted.title': 'Профилът е изтрит',
    'account.deleted.body':
      'Изтриваме данните ти от всички наши системи. Излязохме от всички устройства. Можеш да създадеш нов профил по всяко време.',
    'error.wrong_password': 'Паролата не е вярна.',
    'error.too_many_attempts': 'Твърде много опити. Опитай по-късно.',
    'error.session_not_found': 'Това устройство вече не е в списъка.',
    'error.export_rate_limited': 'Данните могат да се свалят до 3 пъти на час. Опитай по-късно.',
  },
  en: {
    'home.account': 'Account and privacy',
    'account.title': 'Account and privacy',
    'account.home': 'Back to start',
    'account.sessions.title': 'Where you are signed in',
    'account.sessions.intro':
      'These are the devices where your account is open. If you do not recognise one, sign out of it.',
    'account.sessions.loadFailed': 'We could not load your devices.',
    'account.sessions.none': 'No devices are signed in.',
    'account.session.current': 'This device',
    'account.session.unknown': 'Unknown device',
    'account.session.lastUsed': 'Last used: {when}',
    'account.session.signOut': 'Sign out',
    'account.session.signOutLabel': 'Sign out of {device}',
    'account.session.endedNote': 'We signed that device out.',
    'account.signOutEverywhere': 'Sign out of all devices',
    'account.signOutEverywhereNote': 'You will be signed out of this device too.',
    'account.export.title': 'Your data',
    'account.export.body':
      'You can download everything we keep about you in one file (JSON): your account, returns and answers, personal details, documents, prepared returns and messages. The links to documents in the file work for 15 minutes. You can download your data up to 3 times an hour.',
    'account.export.button': 'Download my data',
    'account.export.working': 'Collecting your data',
    'account.export.done': 'We downloaded the file “{file}”.',
    'account.export.shared': 'The file “{file}” is ready. Choose where to save it.',
    'account.export.partial':
      'We could not collect everything (missing: {parts}). Nothing was downloaded. Try again in a moment.',
    'account.export.part.identity': 'account',
    'account.export.part.filing': 'returns',
    'account.export.part.documents': 'documents',
    'account.export.part.submission': 'prepared returns',
    'account.export.part.notifications': 'messages',
    'account.delete.title': 'Delete your account',
    'account.delete.intro':
      'If you delete your account, we delete for good: your account and sign-in, your returns and answers, your personal details, uploaded documents, prepared returns and the history of messages. This cannot be undone.',
    'account.delete.hint': 'If you want to keep your data, download it first.',
    'account.delete.start': 'Delete my account',
    'account.delete.passwordLabel': 'Your password',
    'account.delete.passwordHint': 'You type it again so we know it is you.',
    'account.delete.confirm': 'Yes, delete for good',
    'account.delete.cancel': 'No, keep my account',
    'account.deleted.title': 'Your account is deleted',
    'account.deleted.body':
      'We are deleting your data from all our systems. We signed you out of all devices. You can create a new account at any time.',
    'error.wrong_password': 'The password is not right.',
    'error.too_many_attempts': 'Too many attempts. Try again later.',
    'error.session_not_found': 'That device is no longer in the list.',
    'error.export_rate_limited':
      'You can download your data up to 3 times an hour. Try again later.',
  },
} as const;
