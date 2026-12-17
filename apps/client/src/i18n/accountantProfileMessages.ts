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
    'accountant.profile.status.downgraded':
      'Върна се към личен профил. Можеш да изпратиш нова заявка, когато пожелаеш.',
    // AC02: the account tier on the account screen
    'account.tier.title': 'Вид профил',
    'account.tier.personal': 'Личен профил: подаваш своята декларация.',
    'account.tier.accountant':
      'Профил на счетоводител: подаваш своята декларация и работиш по декларации на клиенти.',
    'account.tier.pending': 'Заявката ти да станеш счетоводител чака проверка.',
    'account.tier.loadFailed': 'Не успяхме да заредим вида на профила ти.',
    'account.tier.downgrade': 'Върни се към личен профил',
    'account.tier.downgradeConfirm':
      'След това няма да работиш по декларации на клиенти. Можеш да изпратиш нова заявка по-късно.',
    'account.tier.downgradeYes': 'Да, върни ме към личен профил',
    'account.tier.cancel': 'Откажи',
    'account.tier.done': 'Профилът ти вече е личен.',
    'error.already_personal': 'Профилът ти вече е личен.',
    'error.downgrade_blocked_active_grants':
      'Още имаш активни достъпи от клиенти. Прекрати ги, преди да се върнеш към личен профил.',
    'error.downgrade_blocked_firm_partner':
      'Ти си партньор във фирма. Предай ролята си, преди да се върнеш към личен профил.',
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
    'accountant.profile.status.downgraded':
      'You went back to a personal account. You can send a new request whenever you like.',
    // AC02: the account tier on the account screen
    'account.tier.title': 'Account type',
    'account.tier.personal': 'Personal account: you file your own return.',
    'account.tier.accountant':
      "Accountant account: you file your own return and work on your clients' returns.",
    'account.tier.pending': 'Your request to become an accountant is waiting to be checked.',
    'account.tier.loadFailed': 'We could not load your account type.',
    'account.tier.downgrade': 'Go back to a personal account',
    'account.tier.downgradeConfirm':
      "You will no longer work on clients' returns. You can send a new request later.",
    'account.tier.downgradeYes': 'Yes, go back to a personal account',
    'account.tier.cancel': 'Cancel',
    'account.tier.done': 'Your account is personal now.',
    'error.already_personal': 'Your account is already personal.',
    'error.downgrade_blocked_active_grants':
      'Clients still give you access. End that access before going back to a personal account.',
    'error.downgrade_blocked_firm_partner':
      'You are a partner of a firm. Hand your role over before going back to a personal account.',
  },
} as const;
