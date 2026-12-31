/**
 * Text of the deletion of the firm or of one client group (V48, ADR 0007, flag `firm.data_erasure`). Merged into
 * `messages` in firmTables.ts. The words for a client group never name a sealed file or anti-money-laundering work.
 * What the law asks to keep is worded generally [verify]. Drafts pending native review.
 */
export const firmErasureMessages = {
  bg: {
    'firm.erasure.title.firm': 'Изтриване на данните на фирмата',
    'firm.erasure.title.client': 'Изтриване на данните на клиента',
    'firm.erasure.entry.firm': 'Изтрий данните на фирмата',
    'firm.erasure.entry.client': 'Изтрий данните на клиента',
    'firm.erasure.entry.note':
      'Само за съдружници. Нищо не се изтрива веднага: първо има второ потвърждение и време за отказ.',
    'firm.erasure.unavailable':
      'Изтриването не е достъпно. Функцията е изключена или само съдружник може да я ползва.',
    'firm.erasure.loadFailed': 'Не успяхме да заредим заявките. Опитай по-късно.',
    'firm.erasure.goes.title': 'Какво се изтрива',
    'firm.erasure.goes.firm':
      'Всички клиенти, досиета, файлове, задачи, съобщения, фактури и счетоводни записи на фирмата. Достъпът на всички членове и клиенти до нея спира, когато изтриването започне. Изтритото не може да бъде върнато.',
    'firm.erasure.goes.client':
      'Досието на клиента с дружествата, файловете, задачите, съобщенията, фактурите и счетоводните му записи във фирмата. Изтритото не може да бъде върнато.',
    'firm.erasure.goes.backups': 'В резервните копия данните остават, докато копията изтекат.',
    'firm.erasure.stays.title': 'Какво остава и защо',
    'firm.erasure.stays.log':
      'Дневникът на достъпа и записът за самото изтриване (кой, кога, колко записа) се пазят за срока по закон.',
    'firm.erasure.stays.sealed':
      'Досиетата, които законът срещу изпирането на пари изисква да се пазят, остават запечатани до изтичане на срока. Никой не може да ги отваря.',
    'firm.erasure.stays.firm':
      'Приетите договорни документи остават като доказателство. Личните профили на членовете и клиентите са техни и не се изтриват.',
    'firm.erasure.stays.client':
      'Личният профил на клиента е негов и не се изтрива. Ако закон още изисква нещо да се пази, изтриването не започва.',
    'firm.erasure.export.title': 'Първо изнеси данните',
    'firm.erasure.export.note':
      'Законът може да изисква фирмата да пази част от тези данни. Вземи си копие, преди да поискаш изтриване.',
    'firm.erasure.export.firm': 'Към изнасянето на данните на фирмата',
    'firm.erasure.export.client': 'Към изнасянето на данните на клиента',
    'firm.erasure.handover.label': 'Какво стана с копието на данните',
    'firm.erasure.handover.received': 'Получихме копието',
    'firm.erasure.handover.declined': 'Отказваме копие',
    'firm.erasure.ask.title': 'Заявка за изтриване',
    'firm.erasure.ask.note':
      'След заявката друг съдружник я потвърждава. Ако си единственият съдружник, можеш да потвърдиш и без друг, един ден по-късно. После има време за отказ и всяка част от системата проверява дали нещо пречи.',
    'firm.erasure.name.firm': 'Напиши името на фирмата, за да потвърдиш: {name}',
    'firm.erasure.name.client': 'Напиши името на клиента, за да потвърдиш: {name}',
    'firm.erasure.name.unknown':
      'Не успяхме да прочетем името. Презареди страницата, преди да поискаш изтриване.',
    'firm.erasure.ask.firm': 'Поискай изтриване на фирмата',
    'firm.erasure.ask.client': 'Поискай изтриване на клиента',
    'firm.erasure.ask.notReady': 'Избери какво стана с копието и напиши името.',
    'firm.erasure.status.title': 'Заявката',
    'firm.erasure.status.requested': 'Чака второ потвърждение. Без него отпада след 7 дни.',
    'firm.erasure.status.waiting': 'Потвърдена. Тече времето за отказ.',
    'firm.erasure.status.started': 'Изтриването е започнало и не може да бъде спряно.',
    'firm.erasure.status.completed': 'Изтриването приключи.',
    'firm.erasure.status.cancelled': 'Заявката е отменена. Нищо не е изтрито.',
    'firm.erasure.status.expired': 'Заявката отпадна без второ потвърждение. Нищо не е изтрито.',
    'firm.erasure.askedBy': 'Поискана от {who} на {when}.',
    'firm.erasure.you': 'теб',
    'firm.erasure.anotherPartner': 'друг съдружник',
    'firm.erasure.stated.received': 'Заявено: копието на данните е получено.',
    'firm.erasure.stated.declined': 'Заявено: не искаме копие.',
    'firm.erasure.until':
      'Изтриването не започва преди {date}. Започва тогава само ако нищо не пречи.',
    'firm.erasure.cancel.note':
      'Всеки съдружник може да отмени, докато изтриването не е започнало.',
    'firm.erasure.cancel.go': 'Отмени изтриването',
    'firm.erasure.confirm.title': 'Второ потвърждение',
    'firm.erasure.confirm.own':
      'Трябва да потвърди друг съдружник. Ако си единственият, можеш да потвърдиш ти най-рано един ден след заявката.',
    'firm.erasure.confirm.other': 'Поискана е от друг. Ако потвърдиш, започва времето за отказ.',
    'firm.erasure.confirm.open': 'Потвърди заявката',
    'firm.erasure.confirm.go': 'Да, потвърждавам изтриването',
    'firm.erasure.confirm.close': 'Не сега',
    'firm.erasure.signedInAgain':
      'Паролата е потвърдена. Натисни бутона още веднъж, за да продължиш.',
    'firm.erasure.services.title': 'Проверка по части',
    'firm.erasure.service.accounting-service': 'Счетоводство',
    'firm.erasure.service.audit-service': 'Дневник на достъпа',
    'firm.erasure.service.billing-service': 'Фактури и плащания',
    'firm.erasure.service.compliance-service': 'Задължителни досиета',
    'firm.erasure.service.conversation-service': 'Съобщения',
    'firm.erasure.service.document-service': 'Файлове',
    'firm.erasure.service.filing-service': 'Декларации',
    'firm.erasure.service.identity-service': 'Достъп и профили',
    'firm.erasure.service.insights-service': 'Справки и търсене',
    'firm.erasure.service.notification-service': 'Известия',
    'firm.erasure.service.practice-service': 'Клиенти и ангажименти',
    'firm.erasure.service.work-service': 'Задачи и срокове',
    'firm.erasure.state.missing': 'Още няма отговор. Засега не е достъпна.',
    'firm.erasure.state.clear': 'Нищо не пречи.',
    'firm.erasure.state.blocked': 'Нещо пречи:',
    'firm.erasure.state.confirmed': 'Готово.',
    'firm.erasure.state.notDone': 'Изчаква. Още не е потвърдила.',
    'firm.erasure.reason.retention_running':
      'Срокът, в който записите трябва да се пазят, още тече.',
    'firm.erasure.reason.client_active': 'Клиентът още не е отбелязан като бивш.',
    'firm.erasure.reason.client_unknown': 'Такъв клиент не е намерен.',
    'firm.erasure.reason.legal_hold': 'Има забрана за изтриване на записи.',
    'firm.erasure.reason.aml_retention_running':
      'Срокът за пазене на досиета по закона срещу изпирането на пари още тече.',
    'firm.erasure.reason.refund_owed': 'Има неприключено връщане на пари.',
    'firm.erasure.reason.payment_in_progress': 'Има плащане без резултат.',
    'firm.erasure.kept.title': 'Какво остана',
    'firm.erasure.kept.access_log': 'Дневникът на достъпа',
    'firm.erasure.kept.contract_evidence': 'Приетите договорни документи',
    'firm.erasure.kept.platform_invoices': 'Нашите фактури към фирмата',
    'firm.erasure.kept.aml_retention': 'Запечатани досиета, изисквани от закона',
    'firm.erasure.kept.records': 'Записи, които законът изисква да се пазят',
    'firm.erasure.kept.until': '{what}, до {date}',
    'firm.erasure.error.erasure_pending': 'Вече има заявка за изтриване.',
    'firm.erasure.error.second_partner_required':
      'Трябва да потвърди друг съдружник. Това важи и ако доскоро във фирмата е имало друг.',
    'firm.erasure.error.confirmation_too_early':
      'Единственият съдружник може да потвърди най-рано един ден след заявката.',
    'firm.erasure.error.erasure_state': 'Заявката вече не може да се промени по този начин.',
    'firm.erasure.error.erasure_not_found': 'Тази заявка не е намерена.',
    'firm.erasure.error.not_found': 'Изтриването не е достъпно.',
    'firm.erasure.error.partner_only': 'Само съдружник може да прави това.',
    'firm.erasure.error.owner_in_person_required':
      'Докато работиш от името на клиент, това не може. Върни се към своя профил.',
    'firm.erasure.error.other': 'Не успяхме. Опитай отново.',
  },
  en: {
    'firm.erasure.title.firm': 'Delete the firm\u2019s data',
    'firm.erasure.title.client': 'Delete the client\u2019s data',
    'firm.erasure.entry.firm': 'Delete the firm\u2019s data',
    'firm.erasure.entry.client': 'Delete this client\u2019s data',
    'firm.erasure.entry.note':
      'Partners only. Nothing is deleted at once: a second confirmation and a time to cancel come first.',
    'firm.erasure.unavailable':
      'Deletion is not available. It is switched off, or only a partner can use it.',
    'firm.erasure.loadFailed': 'We could not load the requests. Try again later.',
    'firm.erasure.goes.title': 'What is deleted',
    'firm.erasure.goes.firm':
      'Every client, file, task, message, invoice and book record of the firm. Members and clients lose their access to it when the deletion starts. What is deleted cannot be brought back.',
    'firm.erasure.goes.client':
      'The client\u2019s file with its companies, files, tasks, messages, invoices and book records in the firm. What is deleted cannot be brought back.',
    'firm.erasure.goes.backups': 'Backups keep the data until they expire.',
    'firm.erasure.stays.title': 'What stays, and why',
    'firm.erasure.stays.log':
      'The access log and the record of the deletion itself (who, when, how many records) are kept for the period the law sets.',
    'firm.erasure.stays.sealed':
      'Files that the anti-money-laundering law requires to be kept stay sealed until their period ends. Nobody can open them.',
    'firm.erasure.stays.firm':
      'The accepted contract documents stay as evidence. The personal accounts of members and clients are theirs and are not deleted.',
    'firm.erasure.stays.client':
      'The client\u2019s own account is theirs and is not deleted. While a law still asks for something to be kept, the deletion does not start.',
    'firm.erasure.export.title': 'Take the export first',
    'firm.erasure.export.note':
      'The law may require the firm to keep some of this data. Take your copy before you ask for the deletion.',
    'firm.erasure.export.firm': 'Go to the firm\u2019s export',
    'firm.erasure.export.client': 'Go to the client\u2019s export',
    'firm.erasure.handover.label': 'What happened to the copy of the data',
    'firm.erasure.handover.received': 'We have received the copy',
    'firm.erasure.handover.declined': 'We decline a copy',
    'firm.erasure.ask.title': 'Ask for the deletion',
    'firm.erasure.ask.note':
      'Another partner then confirms it. If you are the only partner, you can confirm it yourself a day later. After that there is a time to cancel, and every part of the system checks whether anything stands against it.',
    'firm.erasure.name.firm': 'Type the firm\u2019s name to confirm: {name}',
    'firm.erasure.name.client': 'Type the client\u2019s name to confirm: {name}',
    'firm.erasure.name.unknown':
      'We could not read the name. Reload the page before asking for a deletion.',
    'firm.erasure.ask.firm': 'Ask to delete the firm',
    'firm.erasure.ask.client': 'Ask to delete the client',
    'firm.erasure.ask.notReady': 'Say what happened to the copy and type the name.',
    'firm.erasure.status.title': 'The request',
    'firm.erasure.status.requested':
      'Waiting for the second confirmation. Without it, it lapses after 7 days.',
    'firm.erasure.status.waiting': 'Confirmed. The time to cancel is running.',
    'firm.erasure.status.started': 'The deletion has started and cannot be stopped.',
    'firm.erasure.status.completed': 'The deletion is done.',
    'firm.erasure.status.cancelled': 'The request was cancelled. Nothing was deleted.',
    'firm.erasure.status.expired':
      'The request lapsed without a second confirmation. Nothing was deleted.',
    'firm.erasure.askedBy': 'Asked by {who} on {when}.',
    'firm.erasure.you': 'you',
    'firm.erasure.anotherPartner': 'another partner',
    'firm.erasure.stated.received': 'Stated: the copy of the data was received.',
    'firm.erasure.stated.declined': 'Stated: no copy is wanted.',
    'firm.erasure.until':
      'The deletion does not start before {date}. It starts then only if nothing stands against it.',
    'firm.erasure.cancel.note': 'Any partner can cancel until the deletion has started.',
    'firm.erasure.cancel.go': 'Cancel the deletion',
    'firm.erasure.confirm.title': 'Second confirmation',
    'firm.erasure.confirm.own':
      'Another partner has to confirm. If you are the only one, you can confirm a day after asking at the earliest.',
    'firm.erasure.confirm.other': 'Someone else asked. If you confirm, the time to cancel starts.',
    'firm.erasure.confirm.open': 'Confirm the request',
    'firm.erasure.confirm.go': 'Yes, I confirm the deletion',
    'firm.erasure.confirm.close': 'Not now',
    'firm.erasure.signedInAgain': 'Password confirmed. Press the button again to go on.',
    'firm.erasure.services.title': 'Check by part',
    'firm.erasure.service.accounting-service': 'Accounting',
    'firm.erasure.service.audit-service': 'Access log',
    'firm.erasure.service.billing-service': 'Invoices and payments',
    'firm.erasure.service.compliance-service': 'Required records',
    'firm.erasure.service.conversation-service': 'Messages',
    'firm.erasure.service.document-service': 'Files',
    'firm.erasure.service.filing-service': 'Tax returns',
    'firm.erasure.service.identity-service': 'Access and profiles',
    'firm.erasure.service.insights-service': 'Reports and search',
    'firm.erasure.service.notification-service': 'Notifications',
    'firm.erasure.service.practice-service': 'Clients and engagements',
    'firm.erasure.service.work-service': 'Tasks and deadlines',
    'firm.erasure.state.missing': 'No answer yet. Not available for now.',
    'firm.erasure.state.clear': 'Nothing against it.',
    'firm.erasure.state.blocked': 'Something stands against it:',
    'firm.erasure.state.confirmed': 'Done.',
    'firm.erasure.state.notDone': 'Waiting. It has not confirmed yet.',
    'firm.erasure.reason.retention_running':
      'The period in which records have to be kept is still running.',
    'firm.erasure.reason.client_active': 'The client is not marked as former yet.',
    'firm.erasure.reason.client_unknown': 'No such client was found.',
    'firm.erasure.reason.legal_hold': 'A hold on deleting records is in place.',
    'firm.erasure.reason.aml_retention_running':
      'The period for keeping files under the anti-money-laundering law is still running.',
    'firm.erasure.reason.refund_owed': 'A refund is not settled yet.',
    'firm.erasure.reason.payment_in_progress': 'A payment has no result yet.',
    'firm.erasure.kept.title': 'What was kept',
    'firm.erasure.kept.access_log': 'The access log',
    'firm.erasure.kept.contract_evidence': 'The accepted contract documents',
    'firm.erasure.kept.platform_invoices': 'Our invoices to the firm',
    'firm.erasure.kept.aml_retention': 'Sealed files the law requires',
    'firm.erasure.kept.records': 'Records the law requires to keep',
    'firm.erasure.kept.until': '{what}, until {date}',
    'firm.erasure.error.erasure_pending': 'A deletion was already asked for.',
    'firm.erasure.error.second_partner_required':
      'Another partner has to confirm. This also holds when the firm had another partner until recently.',
    'firm.erasure.error.confirmation_too_early':
      'The only partner can confirm a day after asking at the earliest.',
    'firm.erasure.error.erasure_state': 'The request can no longer be changed that way.',
    'firm.erasure.error.erasure_not_found': 'That request was not found.',
    'firm.erasure.error.not_found': 'Deletion is not available.',
    'firm.erasure.error.partner_only': 'Only a partner can do this.',
    'firm.erasure.error.owner_in_person_required':
      'This cannot be done while you act for a client. Go back to your own profile.',
    'firm.erasure.error.other': 'That did not work. Try again.',
  },
};
