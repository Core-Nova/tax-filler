/**
 * Text of saved payment methods (AF40): the portal's saved card and direct-debit mandate, paying an invoice with them
 * and how that went, and the firm's billing settings that pause work on overdue clients. Merged into `messages` in
 * messages.ts. Keys built at run time (`portal.methods.add.<kind>`, `portal.attempt.failed.<reason>`) are read through
 * `copy()`.
 */
export const paymentMethodMessages = {
  bg: {
    'portal.methods.title': 'Начини на плащане',
    'portal.methods.note':
      'Картата или сметката се въвеждат само на страницата на платежния доставчик. Тук пазим само последните четири цифри.',
    'portal.methods.empty': 'Няма запазени начини на плащане.',
    'portal.methods.card': 'Карта {brand} •••• {last4}',
    'portal.methods.mandate': 'Директен дебит от сметка •••• {last4} (мандат {reference})',
    'portal.methods.expiry': 'Валидна до {date}',
    'portal.methods.remove': 'Премахни',
    'portal.methods.removeNamed': 'Премахни {name}',
    'portal.methods.add.card': 'Запази карта',
    'portal.methods.add.direct_debit': 'Разреши директен дебит',
    'portal.methods.failed': 'Не успяхме да го направим сега. Опитай пак.',
    'portal.methods.payWith': 'Плати с {brand} •••• {last4}',
    'portal.methods.chargeFailed': 'Плащането не започна. Опитай пак или плати по друг начин.',
    'portal.attempt.scheduled': '{amount} ще бъдат събрани по директен дебит на {date}.',
    'portal.attempt.pending': 'Плащането на {amount} се обработва.',
    'portal.attempt.succeeded': 'Платено със запазения начин на плащане: {amount}.',
    'portal.attempt.failed.card_declined':
      'Банката отказа плащането на {amount}. Фактурата остава за плащане.',
    'portal.attempt.failed.insufficient_funds':
      'Нямаше достатъчно средства за {amount}. Фактурата остава за плащане.',
    'portal.attempt.failed.expired_method':
      'Картата е изтекла. Запази нова карта или плати по друг начин.',
    'portal.attempt.failed.mandate_revoked':
      'Мандатът за директен дебит е отменен. Фактурата остава за плащане.',
    'portal.attempt.failed.provider_unavailable':
      'Платежният доставчик не отговори. Опитай пак след малко.',
    'portal.attempt.failed.method_removed':
      'Начинът на плащане беше премахнат. Фактурата остава за плащане.',
    'portal.attempt.requiresAction':
      'Плащането на {amount} изисква още една стъпка при твоята банка. Потвърди го и се върни тук.',
    'portal.attempt.requiresActionLater':
      'Плащането на {amount} чака потвърждение от банката. Опитай пак по-късно.',
    'portal.attempt.openBank': 'Продължи към банката',
    'portal.attempt.failed.authentication_failed':
      'Банката не потвърди плащането на {amount}. Фактурата остава за плащане.',
    'portal.methods.inProgress': 'Вече има плащане в ход за тази фактура. Изчакай го да приключи.',
    'portal.attempt.failed.other': 'Плащането на {amount} не мина. Фактурата остава за плащане.',
    'firm.billing.settings': 'Фактуриране',
    'firm.billing.pauseOnOverdue': 'Спирай работата по клиенти с просрочени фактури',
    'firm.billing.pauseNote':
      'Новите задачи на клиента чакат, докато фактурата бъде платена или кредитирана.',
    'firm.billing.overdueDays': 'Спира се {days} дни след падежа.',
    'firm.billing.days': '{days} дни',
    'firm.billing.on': 'Да',
    'firm.billing.off': 'Не',
    'firm.billing.saveFailed': 'Настройката не беше запазена. Опитай пак.',
  },
  en: {
    'portal.methods.title': 'Payment methods',
    'portal.methods.note':
      "The card or account is entered only on the payment provider's page. We keep only the last four digits.",
    'portal.methods.empty': 'No saved payment methods.',
    'portal.methods.card': 'Card {brand} •••• {last4}',
    'portal.methods.mandate': 'Direct debit from account •••• {last4} (mandate {reference})',
    'portal.methods.expiry': 'Valid until {date}',
    'portal.methods.remove': 'Remove',
    'portal.methods.removeNamed': 'Remove {name}',
    'portal.methods.add.card': 'Save a card',
    'portal.methods.add.direct_debit': 'Set up direct debit',
    'portal.methods.failed': 'That did not work just now. Try again.',
    'portal.methods.payWith': 'Pay with {brand} •••• {last4}',
    'portal.methods.chargeFailed': 'The payment did not start. Try again or pay another way.',
    'portal.attempt.scheduled': '{amount} will be collected by direct debit on {date}.',
    'portal.attempt.pending': 'The payment of {amount} is being processed.',
    'portal.attempt.succeeded': 'Paid with the saved payment method: {amount}.',
    'portal.attempt.failed.card_declined':
      'The bank declined the payment of {amount}. The invoice is still to be paid.',
    'portal.attempt.failed.insufficient_funds':
      'There were not enough funds for {amount}. The invoice is still to be paid.',
    'portal.attempt.failed.expired_method':
      'The card has expired. Save a new card or pay another way.',
    'portal.attempt.failed.mandate_revoked':
      'The direct-debit mandate was cancelled. The invoice is still to be paid.',
    'portal.attempt.failed.provider_unavailable':
      'The payment provider did not answer. Try again in a moment.',
    'portal.attempt.failed.method_removed':
      'The payment method was removed. The invoice is still to be paid.',
    'portal.attempt.requiresAction':
      'The payment of {amount} needs one more step with your bank. Confirm it and come back here.',
    'portal.attempt.requiresActionLater':
      'The payment of {amount} is waiting for confirmation from your bank. Try again later.',
    'portal.attempt.openBank': 'Continue to your bank',
    'portal.attempt.failed.authentication_failed':
      'Your bank did not confirm the payment of {amount}. The invoice is still to be paid.',
    'portal.methods.inProgress':
      'A payment for this invoice is already in progress. Wait for it to finish.',
    'portal.attempt.failed.other':
      'The payment of {amount} did not go through. The invoice is still to be paid.',
    'firm.billing.settings': 'Billing',
    'firm.billing.pauseOnOverdue': 'Pause work for clients with overdue invoices',
    'firm.billing.pauseNote': "The client's new jobs wait until the invoice is paid or credited.",
    'firm.billing.overdueDays': 'Work pauses {days} days after the due date.',
    'firm.billing.days': '{days} days',
    'firm.billing.on': 'Yes',
    'firm.billing.off': 'No',
    'firm.billing.saveFailed': 'The setting was not saved. Try again.',
  },
} as const;
