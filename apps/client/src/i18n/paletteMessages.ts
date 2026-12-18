/**
 * Text of the command palette (AF46, features/firm): the three groups, the commands and the spoken status.
 * Merged into `messages` in messages.ts. Keys built at run time: `firm.palette.group.<group>`, `firm.palette.cmd.<id>`.
 */
export const paletteMessages = {
  bg: {
    'firm.palette.title': 'Търсене и команди',
    'firm.palette.label': 'Търси записи, страници и команди',
    'firm.palette.hint': 'Пиши, стрелките избират, Enter отваря, Esc затваря.',
    'firm.palette.listLabel': 'Резултати',
    'firm.palette.group.records': 'Записи',
    'firm.palette.group.pages': 'Страници',
    'firm.palette.group.commands': 'Команди',
    'firm.palette.recent': 'Скоро',
    'firm.palette.count': '{count} резултата',
    'firm.palette.cmd.logTime': 'Отчети време или пусни таймер',
    'firm.palette.cmd.email': 'Напиши имейл (отговор от Входящи)',
    'firm.palette.cmd.meeting': 'Запази среща',
    'firm.palette.cmd.upload': 'Качи документи',
    'firm.palette.cmd.newClient': 'Нов клиент или запитване',
    'firm.palette.cmd.invoice': 'Нова чернова на фактура',
    'firm.palette.cmd.invite': 'Покани колега',
    'firm.palette.cmd.settings': 'Настройки на кантората',
  },
  en: {
    'firm.palette.title': 'Search and commands',
    'firm.palette.label': 'Search records, pages and commands',
    'firm.palette.hint': 'Type, arrows choose, Enter opens, Esc closes.',
    'firm.palette.listLabel': 'Results',
    'firm.palette.group.records': 'Records',
    'firm.palette.group.pages': 'Pages',
    'firm.palette.group.commands': 'Commands',
    'firm.palette.recent': 'Recent',
    'firm.palette.count': '{count} results',
    'firm.palette.cmd.logTime': 'Log time or start a timer',
    'firm.palette.cmd.email': 'Write an e-mail (reply from the Inbox)',
    'firm.palette.cmd.meeting': 'Book a meeting',
    'firm.palette.cmd.upload': 'Upload documents',
    'firm.palette.cmd.newClient': 'New client or lead',
    'firm.palette.cmd.invoice': 'New invoice draft',
    'firm.palette.cmd.invite': 'Invite a colleague',
    'firm.palette.cmd.settings': 'Firm settings',
  },
};
