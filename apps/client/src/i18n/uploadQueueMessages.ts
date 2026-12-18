/**
 * Text of the upload queue's rows (L07): retry, cancel, remove, progress and the reason a file has
 * to be chosen again. Merged into `messages` in messages.ts. Tone: "ти", plain and calm.
 */
export const uploadQueueMessages = {
  bg: {
    'drop.retrying': 'връзката прекъсна, пробваме пак (опит {attempt})',
    'drop.retrying.network': 'няма връзка, пробваме пак (опит {attempt})',
    'drop.retrying.busy': 'сървърът е зает, пробваме пак (опит {attempt})',
    'drop.retry': 'Опитай пак',
    'drop.cancel': 'Откажи',
    'drop.remove': 'Махни',
    'drop.progress': 'напредък на качването',
    'drop.overall': 'Общ напредък на качването',
    'error.file_gone': 'Файлът вече не е наличен. Избери го отново.',
    'error.malware_detected': 'Файлът не мина проверката за сигурност и не го приехме. Качи друг.',
    'error.polyglot_file': 'Файлът не мина проверката за сигурност и не го приехме. Качи друг.',
    'error.active_content': 'Файлът съдържа активно съдържание и не го приехме. Качи друг.',
  },
  en: {
    'drop.retrying': 'the connection dropped, trying again (attempt {attempt})',
    'drop.retrying.network': 'no connection, trying again (attempt {attempt})',
    'drop.retrying.busy': 'the server is busy, trying again (attempt {attempt})',
    'drop.retry': 'Try again',
    'drop.cancel': 'Cancel',
    'drop.remove': 'Remove',
    'drop.progress': 'upload progress',
    'drop.overall': 'Overall upload progress',
    'error.file_gone': 'The file is no longer available. Choose it again.',
    'error.malware_detected':
      'The file did not pass the security check, so we did not accept it. Upload another.',
    'error.polyglot_file':
      'The file did not pass the security check, so we did not accept it. Upload another.',
    'error.active_content': 'The file has active content, so we did not accept it. Upload another.',
  },
} as const;
