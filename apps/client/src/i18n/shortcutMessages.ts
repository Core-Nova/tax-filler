/**
 * Text of the keyboard shortcuts dialog and the print line of the review (R06). Merged into `messages` in messages.ts.
 * Tone: "ти", plain and calm.
 */
export const shortcutMessages = {
  bg: {
    'shortcuts.title': 'Клавишни комбинации',
    'shortcuts.open': 'Клавишни комбинации (?)',
    'shortcuts.close': 'Затвори',
    'shortcuts.next': 'Следващ въпрос',
    'shortcuts.back': 'Предишен въпрос',
    'shortcuts.continue': 'Продължи, когато не пишеш в поле',
    'shortcuts.pick': 'Избери отговор',
    'shortcuts.help': 'Покажи този списък',
    'shortcuts.esc': 'Затвори прозорец или панел',
    'shortcuts.search': 'Търсене, където има',
    'review.print': 'Отпечатай',
    'review.printYear': 'Данъчна година',
    'review.printDraft': 'Чернова, не е подадена',
  },
  en: {
    'shortcuts.title': 'Keyboard shortcuts',
    'shortcuts.open': 'Keyboard shortcuts (?)',
    'shortcuts.close': 'Close',
    'shortcuts.next': 'Next question',
    'shortcuts.back': 'Previous question',
    'shortcuts.continue': 'Continue, when you are not typing in a field',
    'shortcuts.pick': 'Choose an answer',
    'shortcuts.help': 'Show this list',
    'shortcuts.esc': 'Close a dialog or panel',
    'shortcuts.search': 'Search, where there is one',
    'review.print': 'Print',
    'review.printYear': 'Tax year',
    'review.printDraft': 'Draft, not filed',
  },
} as const;
