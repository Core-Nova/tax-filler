/**
 * Text of the consents (D15): the section of the account screen, the "updated terms" screen after sign-in and the notice
 * of a coming change of the terms.
 * Merged into `messages` in messages.ts. `{version}`, `{when}` and `{date}` are put in by the screen. Tone "ти", plain and calm.
 */
export const consentMessages = {
  bg: {
    'signUp.acceptTerms': 'Приемам общите условия и прочетох уведомлението за поверителност.',
    'signUp.readTerms': 'Прочети общите условия (можеш да ги запазиш или отпечаташ)',
    'signUp.readPrivacy': 'Прочети уведомлението за поверителност',
    'signUp.readLabel': 'Текстове, които приемаш с профила',
    'error.password_too_short': 'Паролата е твърде къса: поне 10 знака.',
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
      'Прочети новите версии и избери как да продължиш. Профилът и данните ти остават същите.',
    'consents.gate.accept': 'Приемам новите версии.',
    'consents.gate.continue': 'Продължи',
    'consents.gate.signOut': 'Излез',
    'consents.gate.failed': 'Не успяхме да запишем съгласието. Опитай отново.',
    'consents.gate.effective': 'В сила от {date}.',
    'consents.gate.noSummary': 'Прочети пълния текст, за да видиш какво се променя.',
    'consents.gate.read': 'Прочети пълния текст',
    'consents.gate.refuseTitle': 'Не си съгласен?',
    'consents.gate.refuseBody':
      'Не е нужно да приемаш. Можеш да прекратиш договора без такса и без да посочваш причина: изтегли данните си и изтрий профила си от страницата на профила.',
    'consents.gate.accountOptions': 'Прекрати договора: към профила',
    'consents.gate.stayBody':
      'Или можеш да останеш на условията, действали преди промяната. По закон се заявява писмено в срок до един месец от получаването на известието ни. Ако си го получил по-късно или вече си ни писал, пиши ни оттук.',
    'consents.gate.write': 'Пиши ни, че оставаш на старите условия',
    'consents.gate.writeAddress': 'Къде да ни пишеш: раздел 1.1 от общите условия',
    'consents.gate.openMeanwhile':
      'Докато не приемеш, отворени остават профилът ти, правните текстове и връзката с нас.',
    'consents.notice.label': 'Промяна в общите условия',
    'consents.notice.title': 'Нови общи условия от {date}',
    'consents.notice.noSummary': 'Прочети новия текст, за да видиш какво се променя.',
    'consents.notice.rights':
      'Ако не си съгласен, в срок до един месец от известието ни можеш да прекратиш договора без такса или да ни пишеш, че оставаш на досегашните условия. Дотогава ползваш услугата, без да приемаш новите.',
    'consents.notice.accept': 'Приемам новите условия',
    'consents.notice.read': 'Прочети новите условия и правата си',
    'consents.notice.close': 'Затвори',
  },
  en: {
    'signUp.acceptTerms': 'I accept the terms of service and have read the privacy notice.',
    'signUp.readTerms': 'Read the terms of service (you can save or print them)',
    'signUp.readPrivacy': 'Read the privacy notice',
    'signUp.readLabel': 'Texts you accept with the account',
    'error.password_too_short': 'The password is too short: at least 10 characters.',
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
      'Read the new versions and choose how to go on. Your account and your data stay the same.',
    'consents.gate.accept': 'I accept the new versions.',
    'consents.gate.continue': 'Continue',
    'consents.gate.signOut': 'Sign out',
    'consents.gate.failed': 'We could not save your consent. Try again.',
    'consents.gate.effective': 'Applies from {date}.',
    'consents.gate.noSummary': 'Read the full text to see what changes.',
    'consents.gate.read': 'Read the full text',
    'consents.gate.refuseTitle': 'Do not agree?',
    'consents.gate.refuseBody':
      'You do not have to accept. You can end the contract free of charge and without giving a reason: download your data and delete your account on your account page.',
    'consents.gate.accountOptions': 'End the contract: go to my account',
    'consents.gate.stayBody':
      'Or you can stay on the terms in force before the change. By law you say so in writing within one month of receiving our notice. If you received it later, or have already written to us, write to us from here.',
    'consents.gate.write': 'Write to us that you stay on the old terms',
    'consents.gate.writeAddress': 'Where to write to us: section 1.1 of the terms',
    'consents.gate.openMeanwhile':
      'Until you accept, your account, the legal texts and the way to write to us stay open.',
    'consents.notice.label': 'Change of the terms of service',
    'consents.notice.title': 'New terms of service from {date}',
    'consents.notice.noSummary': 'Read the new text to see what changes.',
    'consents.notice.rights':
      'If you do not agree, within one month of our notice you can end the contract free of charge, or write to us that you stay on the terms you have. Until then you use the service without accepting the new ones.',
    'consents.notice.accept': 'I accept the new terms',
    'consents.notice.read': 'Read the new terms and your rights',
    'consents.notice.close': 'Close',
  },
} as const;
