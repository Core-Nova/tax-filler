/**
 * Text of the upload queue's rows (L07): retry, cancel, remove, progress and the reason a file has
 * to be chosen again. Merged into `messages` in messages.ts. Tone: "ти", plain and calm.
 */
export const uploadQueueMessages = {
  bg: {
    'drop.retrying': 'връзката прекъсна, пробваме пак (опит {attempt})',
    'drop.retry': 'Опитай пак',
    'drop.cancel': 'Откажи',
    'drop.remove': 'Махни',
    'drop.progress': 'напредък на качването',
    'drop.overall': 'Общ напредък на качването',
    'error.file_gone': 'Файлът вече не е наличен. Избери го отново.',
  },
  en: {
    'drop.retrying': 'the connection dropped, trying again (attempt {attempt})',
    'drop.retry': 'Try again',
    'drop.cancel': 'Cancel',
    'drop.remove': 'Remove',
    'drop.progress': 'upload progress',
    'drop.overall': 'Overall upload progress',
    'error.file_gone': 'The file is no longer available. Choose it again.',
  },
} as const;
