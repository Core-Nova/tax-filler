/**
 * Text of paid plans and the right of withdrawal (V14, V31): the "Paid plans" section of the account screen, the withdrawal
 * statement and the purchase consent. Merged into `messages` in messages.ts. The legal wording (ЗЗП чл. 50, 52а, 55,
 * 57) is a draft [verify] until a lawyer has read it; the label of the function is the one the terms promise (section
 * 7.3, "Withdraw from the contract here"). Changing the statement, the request or the acknowledgement needs a new
 * version in `features/plans/model/texts.ts` and in billing-service's configuration; the statement is repeated in the
 * receipt e-mail (notification-service `templates/plan_withdrawal_received`). `plans.checkout.buy` carries only the words
 * of ЗЗП чл. 49, ал. 2; with any other label the buyer is not bound (ал. 3). `{name}` marks a value the screen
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
      'Аз, {name}, уведомявам, че се отказвам от договора си за платения план „{plan}“, сключен на {date}. Искам потвърждението да бъде изпратено на {email}.',
    'plans.confirm.name': 'Име и фамилия',
    'plans.confirm.nameMissing': 'Напиши името си, за да се знае чие е изявлението.',
    'plans.confirm.nameInvalid': 'Използвай само букви, интервал, точка, апостроф и тире.',
    'plans.confirm.accountEmail': 'имейл адреса на профила ми',
    'plans.confirm.emailHint':
      'Потвърждението отива на имейла на профила ти. Ако той вече не е твой, първо го смени от страницата на профила.',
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
    'plans.error.rightEnded':
      'Правото на отказ вече приключи, защото услугата е изпълнена изцяло, затова не можеш да се откажеш оттук. Пиши ни, ако смяташ, че е грешка.',
    'plans.row.rightEnded':
      'Правото на отказ приключи на {date}: услугата е изпълнена изцяло, след като поиска да започне по-рано.',
    'plans.refund.owed': 'Сумата още не е върната; дължим я и ще я върнем.',
    'plans.refund.paid': 'Сумата е върната на {date}.',
    'plans.refund.failed': 'Връщането на сумата не успя. Пиши ни и ще го уредим.',
    'plans.choose': 'Избери план',
    'plans.checkout.title': 'Избор на план',
    'plans.checkout.back': 'Назад към профила',
    'plans.checkout.unavailable': 'Тази страница не е достъпна.',
    'plans.checkout.loadFailed': 'Не успяхме да заредим плановете.',
    'plans.checkout.none': 'Сега не предлагаме платени планове.',
    'plans.checkout.pick': 'Планове',
    'plans.checkout.price': '{price} за {term}',
    'plans.checkout.termOne': '1 ден',
    'plans.checkout.termMany': '{days} дни',
    'plans.checkout.right.title': 'Право на отказ',
    'plans.checkout.right.text':
      'Можеш да се откажеш от договора до 14 дни след сключването му, без да посочваш причина, оттук от страницата „Платени планове“. Ако поискаш услугата да започне по-рано (отметките по-долу), правото на отказ отпада, когато услугата бъде изпълнена изцяло; ако се откажеш преди това, плащаш частта от цената за вече изпълненото.',
    'plans.checkout.terms': 'Прочети условията на плана (версия {version})',
    'plans.checkout.noPayment':
      'Тук все още не се взема плащане: нищо не се удържа от карта. Поръчката само се записва.',
    'plans.checkout.buy': 'Поръчка със задължение за плащане',
    'plans.checkout.termsChanged':
      'Условията на плана се промениха, откакто ги видя. Заредихме новите: прочети ги и потвърди отново.',
    'plans.checkout.error.invalid':
      'Нещо в поръчката не е наред. Презареди страницата и опитай отново.',
    'plans.checkout.error.unknownPlan': 'Този план вече не се предлага. Избери друг.',
    'plans.checkout.error.unknownVersion':
      'Текстът на отметките е променен. Презареди страницата и опитай отново.',
    'plans.checkout.error.required': 'Отбележи и двете полета за ранно начало или нито едно.',
    'plans.checkout.done.title': 'Поръчката е записана',
    'plans.checkout.done.text':
      'Записахме поръчката ти за план „{plan}“. Нищо не е удържано от карта. Ще я видиш в „Платени планове“.',
    'plans.checkout.done.back': 'Към профила',
    'plans.checkout.done.textDue':
      'Записахме поръчката ти за план „{plan}“. Остава да платиш цената на страницата на доставчика на плащания; данните на картата се въвеждат само там.',
    'plans.checkout.done.later': 'Ще платя по-късно',
    'plans.checkout.payNext':
      'След като потвърдиш, плащаш на страницата на доставчика на плащания. Данните на картата се въвеждат само там, не при нас.',
    'plans.payment.due': 'Плащане: предстои',
    'plans.payment.paid': 'Платено на {date}',
    'plans.payment.pay': 'Плати',
    'plans.payment.returnPaid': 'Плащането е прието. Благодарим ти.',
    'plans.payment.returnCancelled': 'Плащането не е завършено. Можеш да платиш по-късно оттук.',
    'plans.payment.error.notDue': 'Тази поръчка вече не чака плащане. Обновихме списъка.',
    'plans.payment.error.unavailable':
      'Страницата за плащане не е достъпна в момента. Опитай отново след малко.',
    'plans.consent.title': 'Кога да започне услугата',
    'plans.consent.intro':
      'Можеш да поискаш услугата да започне веднага. Ако не отбележиш нищо, започваме, когато срокът за отказ изтече.',
    'plans.consent.request':
      'Изрично искам услугата да започне веднага, преди да е изтекъл срокът за отказ.',
    'plans.consent.acknowledgement':
      'Знам, че губя правото си на отказ, когато услугата бъде изпълнена изцяло, и че ако се откажа преди това, ще платя частта от цената за вече изпълненото.',
    'plans.consent.mixed': 'Отбележи и двете полета, за да започнем веднага, или нито едно.',
    'plans.status.ended': 'Прекратен',
    'plans.row.endedOn': 'Договорът е прекратен на {when}',
    'plans.row.performed': 'Услугата е изпълнена изцяло на {date}.',
    'plans.end.open': 'Прекрати договора',
    'plans.end.title': 'Прекратяване на договора',
    'plans.end.text': 'Договорът приключва сега и не може да се възстанови. Профилът ти остава.',
    'plans.end.refund': 'Ще получиш обратно: {amount}',
    'plans.end.refundUnknown':
      'Не успяхме да прочетем сумата за връщане. Можеш да прекратиш договора; сумата ще се види след това.',
    'plans.end.yes': 'Прекрати договора сега',
    'plans.ended.title': 'Договорът е прекратен',
    'plans.error.ended': 'Договорът вече е прекратен.',
    'plans.error.withdrawn': 'От този договор вече е направен отказ.',
    'plans.error.endsWithTerm': 'План за период е изпълнен изцяло едва когато периодът изтече.',
    'plans.confirmation.open': 'Виж потвърждението на договора',
    'plans.confirmation.title': 'Потвърждение на договора',
    'plans.confirmation.save': 'Свали като файл',
    'plans.confirmation.close': 'Затвори потвърждението',
    'plans.confirmation.notFound': 'Няма потвърждение за тази поръчка в този профил.',
    'plans.confirmation.loadFailed': 'Не успяхме да заредим потвърждението. Опитай отново.',
    'plans.confirmation.saveFailed': 'Не успяхме да запишем файла.',
    'plans.confirmation.signInFirst': 'Влез в профила си, за да видиш потвърждението на договора.',
    'plans.confirmation.signIn': 'Вход',
    'plans.closing.intro':
      'Преди да изтриеш профила: имаш платени планове. Можеш първо да се откажеш или да прекратиш договора оттук. Изтриването не зависи от това, а дължима сума се връща и след него.',
    'plans.closing.ifWithdrawn': 'При отказ получаваш обратно: {amount}',
    'plans.closing.ifEnded': 'При прекратяване получаваш обратно: {amount}',
    'plans.closing.waiting': 'Дължим ти сума, която още не е върната.',
    'plans.closing.unreadable':
      'Не успяхме да проверим платените ти планове. Можеш да продължиш с изтриването.',
    'plans.checkout.summary': 'Какво поръчваш',
    'plans.checkout.includes': 'Включено в плана:',
    'plans.checkout.trader.title': 'Търговец',
    'plans.checkout.trader.number': 'ЕИК: {number}',
    'plans.checkout.trader.vat': 'ДДС номер: {number}',
    'plans.checkout.trader.email': 'Имейл: {email}',
    'plans.checkout.trader.phone': 'Телефон: {phone}',
    'plans.checkout.incomplete': 'Липсва информация за плана, затова не може да бъде поръчан сега.',
    'plans.checkout.performed.term': 'Услугата е изпълнена изцяло, когато периодът изтече.',
    'plans.checkout.performed.oneReturn':
      'Услугата е изпълнена изцяло, когато декларацията за избраната година е изготвена и достъпна за изтегляне.',
    'plans.checkout.return.title': 'За коя декларация е планът',
    'plans.checkout.return.loadFailed': 'Не успяхме да заредим годините.',
    'plans.checkout.termsHide': 'Скрий условията на плана (версия {version})',
    'plans.checkout.termsFailed':
      'Не успяхме да заредим условията на плана. Презареди страницата и опитай отново.',
    'plans.checkout.error.returnRequired': 'Избери за коя декларация е планът.',
    'plans.checkout.error.returnNotAllowed':
      'Този план не е за една декларация. Презареди страницата и опитай отново.',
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
      'I, {name}, give notice that I withdraw from my contract for the paid plan “{plan}”, made on {date}. Send the confirmation to {email}.',
    'plans.confirm.name': 'First and last name',
    'plans.confirm.nameMissing': 'Write your name, so that it is clear whose statement this is.',
    'plans.confirm.nameInvalid': 'Use only letters, spaces, dots, apostrophes and hyphens.',
    'plans.confirm.accountEmail': 'the e-mail address of my account',
    'plans.confirm.emailHint':
      'The confirmation goes to the e-mail address of your account. If it is no longer yours, change it first on your account page.',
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
    'plans.error.rightEnded':
      'The right of withdrawal has ended because the service was performed in full, so you cannot withdraw here. Write to us if you think this is a mistake.',
    'plans.row.rightEnded':
      'The right of withdrawal ended on {date}: the service was performed in full after you asked for it to start early.',
    'plans.refund.owed': 'The refund has not been paid yet; we owe it and will pay it back.',
    'plans.refund.paid': 'The refund was paid on {date}.',
    'plans.refund.failed':
      'Paying the refund back did not work. Write to us and we will sort it out.',
    'plans.choose': 'Choose a plan',
    'plans.checkout.title': 'Choose a plan',
    'plans.checkout.back': 'Back to account',
    'plans.checkout.unavailable': 'This page is not available.',
    'plans.checkout.loadFailed': 'We could not load the plans.',
    'plans.checkout.none': 'We offer no paid plans right now.',
    'plans.checkout.pick': 'Plans',
    'plans.checkout.price': '{price} for {term}',
    'plans.checkout.termOne': '1 day',
    'plans.checkout.termMany': '{days} days',
    'plans.checkout.right.title': 'Right of withdrawal',
    'plans.checkout.right.text':
      'You can withdraw from the contract up to 14 days after it is made, without giving a reason, from the “Paid plans” section of your account. If you ask for the service to start earlier (the boxes below), the right of withdrawal ends once the service has been performed in full; if you withdraw before then, you pay the part of the price for what was already performed.',
    'plans.checkout.terms': 'Read the terms of the plan (version {version})',
    'plans.checkout.noPayment':
      'No payment is taken here yet: nothing is charged to a card. Your order is only recorded.',
    'plans.checkout.buy': 'Order with obligation to pay',
    'plans.checkout.termsChanged':
      'The terms of the plan changed since you saw them. We loaded the new ones: read them and confirm again.',
    'plans.checkout.error.invalid':
      'Something in the order is not right. Reload the page and try again.',
    'plans.checkout.error.unknownPlan': 'This plan is no longer offered. Choose another.',
    'plans.checkout.error.unknownVersion':
      'The text of the boxes has changed. Reload the page and try again.',
    'plans.checkout.error.required': 'Tick both boxes for an early start, or neither.',
    'plans.checkout.done.title': 'Order recorded',
    'plans.checkout.done.text':
      'We recorded your order for the plan “{plan}”. Nothing was charged to a card. You will see it under “Paid plans”.',
    'plans.checkout.done.back': 'To the account',
    'plans.checkout.done.textDue':
      'We recorded your order for the plan “{plan}”. What is left is to pay the price on the payment provider’s page; card details are entered only there.',
    'plans.checkout.done.later': 'I will pay later',
    'plans.checkout.payNext':
      'After you confirm, you pay on the payment provider’s page. Card details are entered only there, never with us.',
    'plans.payment.due': 'Payment: due',
    'plans.payment.paid': 'Paid on {date}',
    'plans.payment.pay': 'Pay',
    'plans.payment.returnPaid': 'Payment received. Thank you.',
    'plans.payment.returnCancelled': 'The payment was not completed. You can pay later from here.',
    'plans.payment.error.notDue':
      'This order is no longer waiting for payment. We refreshed the list.',
    'plans.payment.error.unavailable':
      'The payment page is not available right now. Try again shortly.',
    'plans.consent.title': 'When the service starts',
    'plans.consent.intro':
      'You can ask for the service to start at once. If you tick nothing, we start when the withdrawal period ends.',
    'plans.consent.request':
      'I expressly ask that the service starts at once, before the withdrawal period has ended.',
    'plans.consent.acknowledgement':
      'I know that I lose my right of withdrawal once the service has been performed in full, and that if I withdraw before then I pay the part of the price for what was already performed.',
    'plans.consent.mixed': 'Tick both boxes to start at once, or neither.',
    'plans.status.ended': 'Ended',
    'plans.row.endedOn': 'The contract ended on {when}',
    'plans.row.performed': 'The service was performed in full on {date}.',
    'plans.end.open': 'End the contract',
    'plans.end.title': 'Ending the contract',
    'plans.end.text': 'The contract ends now and cannot be restored. Your account stays.',
    'plans.end.refund': 'You get back: {amount}',
    'plans.end.refundUnknown':
      'We could not read the amount to be paid back. You can end the contract; the amount shows afterwards.',
    'plans.end.yes': 'End the contract now',
    'plans.ended.title': 'The contract has ended',
    'plans.error.ended': 'The contract has already ended.',
    'plans.error.withdrawn': 'This contract was already withdrawn from.',
    'plans.error.endsWithTerm':
      'A plan for a period is performed in full only when the period ends.',
    'plans.confirmation.open': 'Read the confirmation of the contract',
    'plans.confirmation.title': 'Confirmation of the contract',
    'plans.confirmation.save': 'Download as a file',
    'plans.confirmation.close': 'Close the confirmation',
    'plans.confirmation.notFound': 'There is no confirmation for this order in this account.',
    'plans.confirmation.loadFailed': 'We could not load the confirmation. Try again.',
    'plans.confirmation.saveFailed': 'We could not save the file.',
    'plans.confirmation.signInFirst': 'Sign in to read the confirmation of your contract.',
    'plans.confirmation.signIn': 'Sign in',
    'plans.closing.intro':
      'Before you delete the account: you have paid plans. You can withdraw from the contract or end it here first. Deleting does not depend on it, and money we owe is paid back afterwards too.',
    'plans.closing.ifWithdrawn': 'If you withdraw you get back: {amount}',
    'plans.closing.ifEnded': 'If you end the contract you get back: {amount}',
    'plans.closing.waiting': 'We owe you a refund that has not been paid yet.',
    'plans.closing.unreadable':
      'We could not check your paid plans. You can go on with the deletion.',
    'plans.checkout.summary': 'What you order',
    'plans.checkout.includes': 'The plan includes:',
    'plans.checkout.trader.title': 'Trader',
    'plans.checkout.trader.number': 'Registration number: {number}',
    'plans.checkout.trader.vat': 'VAT number: {number}',
    'plans.checkout.trader.email': 'E-mail: {email}',
    'plans.checkout.trader.phone': 'Phone: {phone}',
    'plans.checkout.incomplete':
      'Information about the plan is missing, so it cannot be ordered right now.',
    'plans.checkout.performed.term': 'The service has been performed in full when the period ends.',
    'plans.checkout.performed.oneReturn':
      'The service has been performed in full when the return for the chosen year is prepared and available to download.',
    'plans.checkout.return.title': 'Which return the plan is for',
    'plans.checkout.return.loadFailed': 'We could not load the years.',
    'plans.checkout.termsHide': 'Hide the terms of the plan (version {version})',
    'plans.checkout.termsFailed':
      'We could not load the terms of the plan. Reload the page and try again.',
    'plans.checkout.error.returnRequired': 'Choose which return the plan is for.',
    'plans.checkout.error.returnNotAllowed':
      'This plan is not for a single return. Reload the page and try again.',
  },
} as const;
