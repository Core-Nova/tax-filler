/**
 * Text of paid plans and the right of withdrawal (V14): the "Paid plans" section of the account screen, the withdrawal
 * statement and the purchase consent. Merged into `messages` in messages.ts. The legal wording (ЗЗП чл. 50, 52а, 55,
 * 57) is a draft [verify] until a lawyer has read it; the label of the function is the one the terms promise (section
 * 7.3, "Withdraw from the contract here"). Changing the statement, the request or the acknowledgement needs a new
 * version in `features/plans/model/texts.ts` and in billing-service's configuration. `{name}` marks a value the screen
 * puts in. Money is written by the screen from the API's decimal string.
 */
export const planMessages = {
  bg: {
    'plans.title': 'Платени планове',
    'plans.intro':
      'Платените планове, които си купил. В срока за отказ можеш да се откажеш от договора оттук, без да посочваш причина.',
    'plans.loadFailed': 'Не успяхме да заредим плановете ти.',
    'plans.none': 'Нямаш платени планове.',
    'plans.row.name': 'План „{plan}“',
    'plans.row.concluded': 'Договор от {date}',
    'plans.row.lastDay': 'Последен ден за отказ: {date}',
    'plans.row.periodOver': 'Срокът за отказ изтече на {date}',
    'plans.row.status': 'Състояние: {status}',
    'plans.status.active': 'Действа',
    'plans.status.withdrawn': 'Отказан',
    'plans.status.other': 'Друго',
    'plans.row.earlyStart': 'Услугата започна по твое изрично искане още в срока за отказ.',
    'plans.row.withdrawnOn': 'Отказът е получен на {when}',
    'plans.row.refund': 'Сума за връщане: {amount}',
    'plans.withdraw.open': 'Откажете се от договора тук',
    'plans.confirm.title': 'Отказ от договора',
    'plans.confirm.statement':
      'С това уведомявам, че се отказвам от договора си за платения план „{plan}“, сключен на {date}.',
    'plans.confirm.proRata':
      'Поискал си услугата да започне веднага. Ако се откажеш, плащаш частта от цената за вече изпълненото до уведомлението ти.',
    'plans.confirm.yes': 'Потвърждавам отказа от договора',
    'plans.confirm.no': 'Запази договора',
    'plans.received.title': 'Отказът е получен',
    'plans.received.when': 'Получихме изявлението ти на {when}.',
    'plans.received.mail': 'Изпращаме ти потвърждение по имейл, за да го имаш на траен носител.',
    'plans.received.refund':
      'Сумата за връщане е {amount}. Връщаме я до 14 дни от получаването на отказа, със средството, с което си платил.',
    'plans.error.periodOver':
      'Срокът за отказ вече изтече, затова не можеш да се откажеш оттук. Пиши ни, ако смяташ, че е грешка.',
    'plans.error.unknownVersion':
      'Текстът на изявлението е променен. Презареди страницата и опитай отново.',
    'plans.consent.title': 'Кога да започне услугата',
    'plans.consent.intro':
      'Можеш да поискаш услугата да започне веднага. Ако не отбележиш нищо, започваме, когато срокът за отказ изтече.',
    'plans.consent.request':
      'Изрично искам услугата да започне веднага, преди да е изтекъл срокът за отказ.',
    'plans.consent.acknowledgement':
      'Знам, че губя правото си на отказ, когато услугата бъде изпълнена изцяло, и че ако се откажа преди това, ще платя частта от цената за вече изпълненото.',
    'plans.consent.mixed': 'Отбележи и двете полета, за да започнем веднага, или нито едно.',
  },
  en: {
    'plans.title': 'Paid plans',
    'plans.intro':
      'The paid plans you bought. During the withdrawal period you can withdraw from the contract here, without giving a reason.',
    'plans.loadFailed': 'We could not load your plans.',
    'plans.none': 'You have no paid plans.',
    'plans.row.name': 'Plan “{plan}”',
    'plans.row.concluded': 'Contract made on {date}',
    'plans.row.lastDay': 'Last day to withdraw: {date}',
    'plans.row.periodOver': 'The withdrawal period ended on {date}',
    'plans.row.status': 'Status: {status}',
    'plans.status.active': 'Active',
    'plans.status.withdrawn': 'Withdrawn',
    'plans.status.other': 'Other',
    'plans.row.earlyStart':
      'The service started at your express request, within the withdrawal period.',
    'plans.row.withdrawnOn': 'Withdrawal received on {when}',
    'plans.row.refund': 'Refund: {amount}',
    'plans.withdraw.open': 'Withdraw from the contract here',
    'plans.confirm.title': 'Withdrawal from the contract',
    'plans.confirm.statement':
      'I hereby give notice that I withdraw from my contract for the paid plan “{plan}”, made on {date}.',
    'plans.confirm.proRata':
      'You asked for the service to start at once. If you withdraw, you pay the part of the price for what was already performed until you told us.',
    'plans.confirm.yes': 'Confirm withdrawal',
    'plans.confirm.no': 'Keep the contract',
    'plans.received.title': 'Withdrawal received',
    'plans.received.when': 'We received your statement on {when}.',
    'plans.received.mail':
      'We are sending you a confirmation by e-mail, so that you have it on a durable medium.',
    'plans.received.refund':
      'The refund is {amount}. We pay it back within 14 days of receiving your withdrawal, by the means you paid with.',
    'plans.error.periodOver':
      'The withdrawal period is over, so you cannot withdraw here any more. Write to us if you think this is a mistake.',
    'plans.error.unknownVersion':
      'The text of the statement has changed. Reload the page and try again.',
    'plans.consent.title': 'When the service starts',
    'plans.consent.intro':
      'You can ask for the service to start at once. If you tick nothing, we start when the withdrawal period ends.',
    'plans.consent.request':
      'I expressly ask that the service starts at once, before the withdrawal period has ended.',
    'plans.consent.acknowledgement':
      'I know that I lose my right of withdrawal once the service has been performed in full, and that if I withdraw before then I pay the part of the price for what was already performed.',
    'plans.consent.mixed': 'Tick both boxes to start at once, or neither.',
  },
} as const;
