/**
 * Text of the firm side of the public page (AF56, AF62): the settings card, the individual proposal on a person who
 * signed up on the page, and the source label. `firm.pp.problem.<code>` and `firm.pp.proposal.problem.<code>` are read
 * through `copy()`.
 */
export const firmPublicPageMessages = {
  bg: {
    'firm.pp.title': 'Публична страница на фирмата',
    'firm.pp.note':
      'Страница, на която частни лица виждат фирмата, услугите ѝ и могат да се регистрират сами.',
    'firm.pp.on': 'Страницата е отворена',
    'firm.pp.off': 'Страницата е затворена',
    'firm.pp.slug': 'Адрес на страницата',
    'firm.pp.slugHint': 'Малки латински букви, цифри и тирета, например moyata-firma.',
    'firm.pp.introBg': 'Представяне (български)',
    'firm.pp.introEn': 'Представяне (английски)',
    'firm.pp.howBg': 'Как работим (български)',
    'firm.pp.howEn': 'Как работим (английски)',
    'firm.pp.services': 'Услуги за частни лица',
    'firm.pp.noServices': 'Във фирмения каталог още няма услуги.',
    'firm.pp.leadOwner': 'Кой води новите регистрации',
    'firm.pp.leadOwnerNone': 'Никой',
    'firm.pp.notify': 'Кой получава известие при нова регистрация',
    'firm.pp.poa': 'Към предложението прикачвай и пълномощно',
    'firm.pp.save': 'Запази страницата',
    'firm.pp.saved': 'Страницата е запазена.',
    'firm.pp.readonly': 'Страницата се променя от тези, които управляват фирмата.',
    'firm.pp.reload': 'Зареди запазената страница',
    'firm.pp.loadFailed': 'Не успяхме да заредим настройките на страницата.',
    'firm.pp.problem.record_changed':
      'Някой друг промени страницата, докато я редактираше. Зареди я отново и повтори промяната.',
    'firm.pp.problem.slug_taken': 'Този адрес е зает от друга фирма. Избери друг.',
    'firm.pp.problem.slug_required': 'Отворената страница има нужда от адрес.',
    'firm.pp.problem.slug_invalid':
      'Адресът е от 3 до 40 малки латински букви, цифри и тирета, без тире в началото и края.',
    'firm.pp.problem.validation_failed': 'Страницата не е приета. Провери услугите и хората.',
    'firm.pp.problem.service_not_live': 'Една от избраните услуги вече не е активна.',
    'firm.pp.problem.precondition_required': 'Зареди страницата отново и опитай пак.',
    'firm.pp.problem.generic': 'Нещо не стана. Опитай пак.',
    'firm.pp.proposal.title': 'Индивидуално предложение',
    'firm.pp.proposal.note':
      'Човекът се е регистрирал сам. Направи чернова на предложение с услугите от публичната страница.',
    'firm.pp.proposal.year': 'Данъчна година',
    'firm.pp.proposal.create': 'Направи индивидуално предложение',
    'firm.pp.proposal.problem.year': 'Въведи година между 2000 и 2100.',
    'firm.pp.proposal.problem.validation_failed':
      'Няма услуга на страницата или клиентът няма запис за физическо лице.',
    'firm.pp.proposal.problem.not_found': 'Клиентът не е намерен.',
    'firm.pp.proposal.problem.conflict': 'Нещо се промени. Опитай пак.',
    'firm.pp.proposal.problem.forbidden': 'Нямаш право да правиш предложения.',
    'firm.pp.proposal.problem.generic': 'Нещо не стана. Опитай пак.',
    'firm.referral.source.self_signup': 'Сам се регистрира (публична страница)',
  },
  en: {
    'firm.pp.title': "The firm's public page",
    'firm.pp.note':
      'A page where private persons see the firm and its services and can sign up on their own.',
    'firm.pp.on': 'The page is open',
    'firm.pp.off': 'The page is closed',
    'firm.pp.slug': 'Page address',
    'firm.pp.slugHint': 'Lowercase Latin letters, digits and hyphens, for example my-firm.',
    'firm.pp.introBg': 'Introduction (Bulgarian)',
    'firm.pp.introEn': 'Introduction (English)',
    'firm.pp.howBg': 'How we work (Bulgarian)',
    'firm.pp.howEn': 'How we work (English)',
    'firm.pp.services': 'Services for private persons',
    'firm.pp.noServices': 'The firm catalogue has no services yet.',
    'firm.pp.leadOwner': 'Who leads new sign-ups',
    'firm.pp.leadOwnerNone': 'Nobody',
    'firm.pp.notify': 'Who is told about a new sign-up',
    'firm.pp.poa': 'Draft a power of attorney with the proposal',
    'firm.pp.save': 'Save the page',
    'firm.pp.saved': 'The page is saved.',
    'firm.pp.readonly': 'Only those who manage the firm change the page.',
    'firm.pp.reload': 'Load the stored page',
    'firm.pp.loadFailed': 'We could not load the page settings.',
    'firm.pp.problem.record_changed':
      'Someone else changed the page while you were editing. Load it again and repeat your change.',
    'firm.pp.problem.slug_taken': 'Another firm already uses this address. Choose another.',
    'firm.pp.problem.slug_required': 'An open page needs an address.',
    'firm.pp.problem.slug_invalid':
      'The address is 3 to 40 lowercase Latin letters, digits and hyphens, with no hyphen at either end.',
    'firm.pp.problem.validation_failed':
      'The page was not accepted. Check the services and people.',
    'firm.pp.problem.service_not_live': 'One of the chosen services is no longer live.',
    'firm.pp.problem.precondition_required': 'Load the page again and try again.',
    'firm.pp.problem.generic': 'Something went wrong. Please try again.',
    'firm.pp.proposal.title': 'Individual proposal',
    'firm.pp.proposal.note':
      "This person signed up on their own. Draft a proposal from the public page's services.",
    'firm.pp.proposal.year': 'Tax year',
    'firm.pp.proposal.create': 'Make an individual proposal',
    'firm.pp.proposal.problem.year': 'Enter a year between 2000 and 2100.',
    'firm.pp.proposal.problem.validation_failed':
      'The page has no live service, or the client has no person record.',
    'firm.pp.proposal.problem.not_found': 'The client was not found.',
    'firm.pp.proposal.problem.conflict': 'Something changed. Please try again.',
    'firm.pp.proposal.problem.forbidden': 'You may not make proposals.',
    'firm.pp.proposal.problem.generic': 'Something went wrong. Please try again.',
    'firm.referral.source.self_signup': 'Signed up alone (public page)',
  },
} as const;
