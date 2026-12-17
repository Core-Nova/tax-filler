/**
 * Text for the accountant workspace area (AC11): workspaces, client slots, managed clients, working on a client's
 * return and the way back, plus the refusals of the client switch. Merged into `messages` in messages.ts. The tone
 * is "ти" (bg) and plain (en), calm, no exclamation marks. Drafts pending native review.
 */
export const accountantWorkspaceMessages = {
  bg: {
    'aw.title': 'Работно пространство',
    'aw.intro':
      'Твоето работно място и фирмите, в които работиш: места за клиенти за сезона и клиентите, които водиш.',
    'aw.open': 'Работно пространство',
    'aw.back': 'Към началото',
    'aw.none': 'Още нямаш работно пространство.',
    'aw.loadFailed': 'Не успяхме да заредим работните пространства.',
    'aw.kind.solo': 'Собствено пространство',
    'aw.kind.firm': 'Счетоводна къща',
    'aw.select': 'Избери',
    'aw.selected': 'Избрано',
    'aw.slots.title': 'Места за клиенти, сезон {season}',
    'aw.slots.line': 'Заети {used} от {limit}',
    'aw.slots.full': 'Всички места са заети. За още клиенти сменете плана.',
    'aw.slots.failed': 'Не успяхме да заредим местата за клиенти.',
    'aw.clients.title': 'Клиенти',
    'aw.clients.soon':
      'Скоро: тук ще водиш клиенти, които нямат собствен профил. Все още не е налично.',
    'aw.clients.none': 'Още нямаш клиенти в това пространство.',
    'aw.clients.failed': 'Не успяхме да заредим клиентите.',
    'aw.client.active': 'Активен',
    'aw.client.archived': 'Архивиран',
    'aw.client.invited': 'Поканен в собствен профил',
    'aw.client.work': 'Работи по декларацията на клиента',
    'acting.backToWorkspace': 'Назад към моето пространство',
    'acting.backToWorkspaceLabel': 'Назад към моето работно пространство от клиент {ref}',
    'error.client_not_found': 'Не намерихме този клиент в избраното пространство.',
    'error.workspace_not_found': 'Не намерихме това работно пространство.',
    'error.not_implemented': 'Това още не е налично. Скоро ще е.',
  },
  en: {
    'aw.title': 'Workspace',
    'aw.intro':
      'Your own workspace and the firms you work in: client places for the season and the clients you manage.',
    'aw.open': 'Workspace',
    'aw.back': 'Back to start',
    'aw.none': 'You have no workspace yet.',
    'aw.loadFailed': 'We could not load the workspaces.',
    'aw.kind.solo': 'Own workspace',
    'aw.kind.firm': 'Accounting firm',
    'aw.select': 'Choose',
    'aw.selected': 'Chosen',
    'aw.slots.title': 'Client places, season {season}',
    'aw.slots.line': '{used} of {limit} used',
    'aw.slots.full': 'All places are taken. Change your plan for more clients.',
    'aw.slots.failed': 'We could not load the client places.',
    'aw.clients.title': 'Clients',
    'aw.clients.soon':
      'Coming soon: you will manage clients without an account of their own here. Not available yet.',
    'aw.clients.none': 'You have no clients in this workspace yet.',
    'aw.clients.failed': 'We could not load the clients.',
    'aw.client.active': 'Active',
    'aw.client.archived': 'Archived',
    'aw.client.invited': 'Invited to their own account',
    'aw.client.work': "Work on this client's return",
    'acting.backToWorkspace': 'Back to my workspace',
    'acting.backToWorkspaceLabel': "Back to my workspace from client {ref}'s return",
    'error.client_not_found': 'We could not find this client in the chosen workspace.',
    'error.workspace_not_found': 'We could not find this workspace.',
    'error.not_implemented': 'This is not available yet. It is coming soon.',
  },
} as const;
