/**
 * Text of the record side sheet on a wide web page (AF45, features/firm). Merged into `messages` in messages.ts.
 * Tab keys are built at run time: `firm.sheet.tab.<details|comments|history|how>`.
 */
export const recordSheetMessages = {
  bg: {
    'firm.sheet.label': 'Запис',
    'firm.sheet.close': 'Затвори',
    'firm.sheet.tabs': 'Раздели на записа',
    'firm.sheet.tab.details': 'Детайли',
    'firm.sheet.tab.comments': 'Коментари',
    'firm.sheet.tab.history': 'История',
    'firm.sheet.tab.how': 'Как работи',
    'firm.sheet.noComments': 'За този вид запис няма коментари.',
    'firm.sheet.how.status': 'Сега записът е в състояние „{status}“.',
    'firm.sheet.how.intro':
      'Записът минава през състояния. Какво може да се направи сега, решава системата според правата ви и състоянието.',
    'firm.sheet.how.steps': 'Възможни следващи стъпки',
    'firm.sheet.how.none': 'Сега няма следваща стъпка.',
    'firm.sheet.how.locked': 'Записът е заключен и не може да се променя.',
    'firm.sheet.how.where': 'Стъпките се правят от раздел „Детайли“.',
  },
  en: {
    'firm.sheet.label': 'Record',
    'firm.sheet.close': 'Close',
    'firm.sheet.tabs': 'Sections of the record',
    'firm.sheet.tab.details': 'Details',
    'firm.sheet.tab.comments': 'Comments',
    'firm.sheet.tab.history': 'History',
    'firm.sheet.tab.how': 'How it works',
    'firm.sheet.noComments': 'This kind of record has no comments.',
    'firm.sheet.how.status': 'The record is now in the state "{status}".',
    'firm.sheet.how.intro':
      'A record moves through states. What can be done now is decided by the system from your permissions and the state.',
    'firm.sheet.how.steps': 'Possible next steps',
    'firm.sheet.how.none': 'There is no next step now.',
    'firm.sheet.how.locked': 'The record is locked and cannot be changed.',
    'firm.sheet.how.where': 'The steps are taken from the Details tab.',
  },
};
