/**
 * V44: a private person's proposal in the portal: the order button, the early-start ticks, the confirmation and the
 * withdrawal. Merged in portalTables.ts.
 */
export const consumerMessages = {
  bg: {
    'portal.consumer.order': 'Поръчка със задължение за плащане',
    'portal.consumer.earlyNote':
      'Двете отметки по-долу са по желание и вървят заедно. Без тях работата започва чак след срока за отказ от {days} дни.',
    'portal.consumer.bothOrNone': 'Отбележи и двете или нито една.',
    'portal.consumer.missing': 'Кантората трябва да изпрати предложението отново.',
    'portal.consumer.periodOver': 'Срокът за отказ изтече.',
    'portal.consumer.contractTitle': 'Твоят договор',
    'portal.consumer.lastDay': 'Можеш да се откажеш до {date} включително.',
    'portal.consumer.started': 'Работата може да е започнала.',
    'portal.consumer.startsAt': 'Работата може да започне на {date}.',
    'portal.consumer.read': 'Прочети потвърждението на договора',
    'portal.consumer.save': 'Запази потвърждението',
    'portal.consumer.readFailed': 'Не успяхме да заредим потвърждението. Опитай отново.',
    'portal.consumer.withdrawStart': 'Откажете се от договора тук',
    'portal.consumer.name': 'Твоето име',
    'portal.consumer.withdrawConfirm': 'Потвърждавам отказа от договора',
    'portal.consumer.receipt': 'Получихме отказа ти',
    'portal.consumer.receivedAt': 'Получен на {date} от {name}.',
    'portal.consumer.payable': 'Дължиш за извършеното: {amount}',
    'portal.consumer.notOwed': 'Не дължиш: {amount}',
    'portal.consumer.unsettled': 'Кантората още не е посочила колко от работата е свършена.',
    'portal.consumer.refundBy': 'Ако е платено повече, кантората ти връща разликата до {date}.',
  },
  en: {
    'portal.consumer.order': 'Order with obligation to pay',
    'portal.consumer.earlyNote':
      'The two ticks below are optional and go together. Without them the work starts only after the withdrawal period of {days} days.',
    'portal.consumer.bothOrNone': 'Tick both or neither.',
    'portal.consumer.missing': 'The firm has to send the proposal again.',
    'portal.consumer.periodOver': 'The withdrawal period has ended.',
    'portal.consumer.contractTitle': 'Your contract',
    'portal.consumer.lastDay': 'You can withdraw until {date} inclusive.',
    'portal.consumer.started': 'The work may have started.',
    'portal.consumer.startsAt': 'The work may start on {date}.',
    'portal.consumer.read': 'Read the confirmation of the contract',
    'portal.consumer.save': 'Save the confirmation',
    'portal.consumer.readFailed': 'We could not load the confirmation. Please try again.',
    'portal.consumer.withdrawStart': 'Withdraw from the contract here',
    'portal.consumer.name': 'Your name',
    'portal.consumer.withdrawConfirm': 'Confirm withdrawal',
    'portal.consumer.receipt': 'We received your withdrawal',
    'portal.consumer.receivedAt': 'Received on {date} from {name}.',
    'portal.consumer.payable': 'You owe for the work done: {amount}',
    'portal.consumer.notOwed': 'You do not owe: {amount}',
    'portal.consumer.unsettled': 'The firm has not yet said how much of the work was done.',
    'portal.consumer.refundBy': 'If you paid more, the firm pays the difference back by {date}.',
  },
} as const;
