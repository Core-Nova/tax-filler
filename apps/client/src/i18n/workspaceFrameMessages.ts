/**
 * Text of the firm workspace frame on a wide web page (AF44, features/firm): the sidebar groups and the badge names.
 * Merged into `messages` in messages.ts. Keys built at run time: `firm.nav.group.<group>`, `firm.nav.badge.<kind>`.
 * A badge says what it counts; `{count}` is the number the list behind it shows.
 */
export const workspaceFrameMessages = {
  bg: {
    'firm.nav.label': 'Основна навигация',
    'firm.nav.group.work': 'Работа',
    'firm.nav.group.clients': 'Клиенти',
    'firm.nav.group.money': 'Пари',
    'firm.nav.group.firm': 'Кантора',
    'firm.nav.badge.unassigned': '{count} неразпределени',
  },
  en: {
    'firm.nav.label': 'Main navigation',
    'firm.nav.group.work': 'Work',
    'firm.nav.group.clients': 'Clients',
    'firm.nav.group.money': 'Money',
    'firm.nav.group.firm': 'Firm',
    'firm.nav.badge.unassigned': '{count} unassigned',
  },
};
