/**
 * Text of the consents (D15): the section of the account screen and the "updated terms" screen after sign-in.
 * Merged into `messages` in messages.ts. `{version}`, `{when}` and `{date}` are put in by the screen. Tone "ти", plain and calm.
 */
export const consentMessages = {
  bg: {
    'signUp.acceptTerms': 'Приемам общите условия и прочетох уведомлението за поверителност.',
    'error.terms_not_accepted': 'За да създадеш профил, приеми общите условия.',
    'error.outdated_version':
      'Текстът междувременно е обновен. Зареди отново и прочети новата версия.',
    'error.withdrawal_not_allowed':
      'Това съгласие не може да се оттегли. Ако не искаш да продължиш, можеш да изтриеш профила си.',
    'error.unknown_purpose': 'Това съгласие вече не се използва.',
    'consents.title': 'Съгласия',
    'consents.intro': 'Какво си приел, коя версия на текста и кога.',
    'consents.loadFailed': 'Не успяхме да заредим съгласията.',
    'consents.purpose.terms': 'Общи условия',
    'consents.purpose.privacy': 'Уведомление за поверителност',
    'consents.status.given': 'Прието',
    'consents.status.withdrawn': 'Оттеглено',
    'consents.status.none': 'Не е прието',
    'consents.version': 'Версия {version}',
    'consents.when': 'на {when}',
    'consents.draftVersion': 'чернова',
    'consents.outdated': 'Има нова версия ({version}).',
    'consents.required': 'Нужно за услугата. Оттегля се само с изтриване на профила.',
    'consents.withdrawLabel': 'Оттегли съгласието: {name}',
    'consents.giveLabel': 'Дай съгласие: {name}',
    'consents.gate.title': 'Обновихме условията',
    'consents.gate.body':
      'Преди да продължиш, прочети новите версии и ги приеми. Профилът и данните ти остават същите.',
    'consents.gate.accept': 'Приемам новите версии.',
    'consents.gate.continue': 'Продължи',
    'consents.gate.signOut': 'Излез',
    'consents.gate.failed': 'Не успяхме да запишем съгласието. Опитай отново.',
    'consents.gate.effective': 'В сила от {date}.',
    'consents.gate.noSummary': 'Прочети пълния текст, за да видиш какво се променя.',
    'consents.gate.read': 'Прочети пълния текст',
    'consents.gate.refuseTitle': 'Не си съгласен?',
    'consents.gate.refuseBody':
      'Не е нужно да приемаш. Можеш да излезеш или от страницата на профила да изтеглиш данните си и да изтриеш профила си.',
    'consents.gate.accountOptions': 'Към профила: данни и изтриване',
  },
  en: {
    'signUp.acceptTerms': 'I accept the terms of service and have read the privacy notice.',
    'error.terms_not_accepted': 'To create an account, accept the terms of service.',
    'error.outdated_version':
      'The text was updated in the meantime. Reload and read the new version.',
    'error.withdrawal_not_allowed':
      'This consent cannot be withdrawn. If you do not want to go on, you can delete your account.',
    'error.unknown_purpose': 'This consent is no longer used.',
    'consents.title': 'Consents',
    'consents.intro': 'What you accepted, which version of the text and when.',
    'consents.loadFailed': 'We could not load your consents.',
    'consents.purpose.terms': 'Terms of service',
    'consents.purpose.privacy': 'Privacy notice',
    'consents.status.given': 'Accepted',
    'consents.status.withdrawn': 'Withdrawn',
    'consents.status.none': 'Not accepted',
    'consents.version': 'Version {version}',
    'consents.when': 'on {when}',
    'consents.draftVersion': 'draft',
    'consents.outdated': 'A new version is out ({version}).',
    'consents.required': 'Needed for the service. Withdrawn only by deleting the account.',
    'consents.withdrawLabel': 'Withdraw consent: {name}',
    'consents.giveLabel': 'Give consent: {name}',
    'consents.gate.title': 'We updated our terms',
    'consents.gate.body':
      'Before you go on, read the new versions and accept them. Your account and your data stay the same.',
    'consents.gate.accept': 'I accept the new versions.',
    'consents.gate.continue': 'Continue',
    'consents.gate.signOut': 'Sign out',
    'consents.gate.failed': 'We could not save your consent. Try again.',
    'consents.gate.effective': 'Applies from {date}.',
    'consents.gate.noSummary': 'Read the full text to see what changes.',
    'consents.gate.read': 'Read the full text',
    'consents.gate.refuseTitle': 'Do not agree?',
    'consents.gate.refuseBody':
      'You do not have to accept. You can sign out, or download your data and delete your account from your account page.',
    'consents.gate.accountOptions': 'Go to my account: data and deletion',
  },
} as const;
