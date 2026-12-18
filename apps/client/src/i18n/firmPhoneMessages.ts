/**
 * Text of the firm workspace on a phone (AF29, ADR 0001): the "open this on a computer" note that stands in for boards,
 * bulk document views and heavy tables on a narrow screen. Merged into `messages` in messages.ts.
 */
export const firmPhoneMessages = {
  bg: {
    'firm.phone.web.title': 'По-удобно на компютър',
    'firm.phone.web.body':
      '{screen} е за работа с много записи наведнъж и не се побира удобно на телефон. Отворете го на компютър, а на телефона работете с Днес, Входяща поща, разговорите, календара и одобренията.',
    'firm.phone.web.share': 'Изпратете си връзката',
    'firm.phone.web.shareLabel': 'Изпратете си връзката към {screen}',
    'firm.phone.web.address': 'Адрес: {url}',
    'firm.phone.web.back': 'Към още',
    'firm.phone.screen.pipelines': 'Работните потоци (таблото)',
    'firm.phone.screen.documents': 'Документите на всички клиенти',
    'firm.phone.screen.reports': 'Справките',
    'firm.phone.screen.registers': 'Регистрите',
  },
  en: {
    'firm.phone.web.title': 'Better on a computer',
    'firm.phone.web.body':
      '{screen} works on many records at once and does not fit comfortably on a phone. Open it on a computer; on the phone use Today, Inbox, conversations, the calendar and approvals.',
    'firm.phone.web.share': 'Send me the link',
    'firm.phone.web.shareLabel': 'Send me the link to {screen}',
    'firm.phone.web.address': 'Address: {url}',
    'firm.phone.web.back': 'Back to More',
    'firm.phone.screen.pipelines': 'The pipeline board',
    'firm.phone.screen.documents': 'Documents of all clients',
    'firm.phone.screen.reports': 'The reports',
    'firm.phone.screen.registers': 'The registers',
  },
} as const;
