/**
 * Text of "Become an accountant" (N01): the request to be verified as an accountant and where it stands. Merged into
 * `messages` in messages.ts. The tone is "ти", plain and calm; no exclamation marks.
 */
export const accountantProfileMessages = {
  bg: {
    'account.accountant.open': 'Стани счетоводител',
    'accountant.profile.title': 'Стани счетоводител',
    'accountant.profile.intro':
      'Като проверен счетоводител можеш да приемаш покани от клиенти и да работиш по техните декларации. Екипът ни проверява всяка заявка в професионалния регистър.',
    'accountant.profile.loadFailed': 'Не успяхме да заредим заявката ти.',
    'accountant.profile.retry': 'Опитай отново',
    'accountant.profile.name': 'Име, което виждат клиентите',
    'accountant.profile.nameMissing': 'Напиши име.',
    'accountant.profile.nameTooLong': 'Името е твърде дълго (до 120 знака).',
    'accountant.profile.number': 'Регистрационен номер (по желание)',
    'accountant.profile.numberHint': 'Номерът ти в професионалния регистър, ако имаш такъв.',
    'accountant.profile.numberTooLong': 'Номерът е твърде дълъг (до 40 знака).',
    'accountant.profile.send': 'Изпрати заявката',
    'accountant.profile.update': 'Изпрати отново',
    'accountant.profile.status.pending': 'Заявката ти чака проверка.',
    'accountant.profile.status.verified': 'Ти си проверен счетоводител.',
    'accountant.profile.status.rejected':
      'Заявката ти беше отказана. Можеш да я поправиш и да я изпратиш отново.',
    'accountant.profile.status.suspended': 'Профилът ти на счетоводител е спрян. Свържи се с нас.',
    'accountant.profile.sent': 'Изпратено на {date}',
    'accountant.profile.back': 'Към профила',
    'error.accountant_profile_locked': 'Проверената заявка не може да се променя оттук.',
  },
  en: {
    'account.accountant.open': 'Become an accountant',
    'accountant.profile.title': 'Become an accountant',
    'accountant.profile.intro':
      'As a verified accountant you can accept invitations from clients and work on their returns. Our team checks every request against the professional register.',
    'accountant.profile.loadFailed': 'We could not load your request.',
    'accountant.profile.retry': 'Try again',
    'accountant.profile.name': 'Name your clients see',
    'accountant.profile.nameMissing': 'Enter a name.',
    'accountant.profile.nameTooLong': 'The name is too long (up to 120 characters).',
    'accountant.profile.number': 'Registration number (optional)',
    'accountant.profile.numberHint': 'Your number in the professional register, if you have one.',
    'accountant.profile.numberTooLong': 'The number is too long (up to 40 characters).',
    'accountant.profile.send': 'Send the request',
    'accountant.profile.update': 'Send again',
    'accountant.profile.status.pending': 'Your request is waiting to be checked.',
    'accountant.profile.status.verified': 'You are a verified accountant.',
    'accountant.profile.status.rejected':
      'Your request was turned down. You can correct it and send it again.',
    'accountant.profile.status.suspended':
      'Your accountant profile is suspended. Please contact us.',
    'accountant.profile.sent': 'Sent on {date}',
    'accountant.profile.back': 'Back to the account',
    'error.accountant_profile_locked': 'A verified request cannot be changed here.',
  },
} as const;
