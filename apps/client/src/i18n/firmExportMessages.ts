/**
 * Text of the firm-wide export of every client's files (AF27, flags `firm.files` and `firm.firm_export`): the card in
 * Settings, portal and security. Merged into `messages` in firmTables.ts. Drafts pending native review.
 */
export const firmExportMessages = {
  bg: {
    'firm.fexp.title': 'Изнасяне на файловете на всички клиенти',
    'firm.fexp.note':
      'Един архив с текущите файлове на клиентите, които можете да виждате. Само съдружник може да го поиска.',
    'firm.fexp.none': 'Още няма направен архив.',
    'firm.fexp.start': 'Изнеси файловете на всички клиенти',
    'firm.fexp.startAgain': 'Направи нов архив',
    'firm.fexp.download': 'Изтегли архива',
    'firm.fexp.progress': '{done} от {total} клиента',
    'firm.fexp.leftOut':
      '{n} клиента са пропуснати, защото нямате право да ги виждате. Те не се назовават.',
    'firm.fexp.status.queued': 'Чака ред. Скоро ще започне.',
    'firm.fexp.status.running': 'Архивът се подготвя. Може да напуснете страницата, ще продължи.',
    'firm.fexp.status.ready': 'Архивът е готов и се пази до {date}.',
    'firm.fexp.status.expired':
      'Последният архив е изтекъл и е изтрит. Направете нов, ако ви трябва.',
    'firm.fexp.failed.too_large':
      'Архивът не е направен: файловете са твърде много или твърде големи за един архив. Свържете се с поддръжката.',
    'firm.fexp.failed.timed_out': 'Архивът не е направен: отне твърде дълго. Опитайте отново.',
    'firm.fexp.failed.build_failed':
      'Архивът не успя да се състави. Опитайте отново, а ако се повтори, се свържете с поддръжката.',
    'firm.fexp.confirm.title': 'Да направим ли архива?',
    'firm.fexp.confirm.contents':
      'Съдържа текущата версия на всеки файл (без кошчето) на всички клиенти, които можете да виждате, подредени по клиент, и опис със сумите за проверка на файловете. Клиентите, които не можете да виждате, се пропускат.',
    'firm.fexp.confirm.kept':
      'Архивът се пази 7 дни и после се изтрива. Връзката за изтегляне важи 15 минути, а всяко изтегляне се записва в дневника на достъпа.',
    'firm.fexp.confirm.yes': 'Започни изнасянето',
    'firm.fexp.confirm.no': 'Отказ',
    'firm.fexp.loadFailed': 'Не успяхме да заредим изнасянето. Опитайте по-късно.',
    'firm.fexp.problem': 'Не успяхме. Опитайте отново.',
    'firm.fexp.partnerOnly': 'Само съдружник може да изнася файловете на всички клиенти.',
    'firm.fexp.gone': 'Този архив вече не съществува. Направете нов.',
    'firm.fexp.notReady': 'Архивът още не е готов или е изтекъл.',
  },
  en: {
    'firm.fexp.title': 'Export every client\u2019s files',
    'firm.fexp.note':
      'One archive with the current files of the clients you may see. Only a partner can ask for it.',
    'firm.fexp.none': 'No export has been made yet.',
    'firm.fexp.start': 'Export every client\u2019s files',
    'firm.fexp.startAgain': 'Make a new export',
    'firm.fexp.download': 'Download the archive',
    'firm.fexp.progress': '{done} of {total} clients',
    'firm.fexp.leftOut':
      '{n} clients were left out because you may not see them. They are not named.',
    'firm.fexp.status.queued': 'Waiting for its turn. It will start shortly.',
    'firm.fexp.status.running':
      'The archive is being prepared. You can leave this page; it carries on.',
    'firm.fexp.status.ready': 'The archive is ready and kept until {date}.',
    'firm.fexp.status.expired':
      'The last archive has expired and was deleted. Make a new one if you need it.',
    'firm.fexp.failed.too_large':
      'The archive was not made: there are too many or too large files for one archive. Please contact support.',
    'firm.fexp.failed.timed_out': 'The archive was not made: it took too long. Please try again.',
    'firm.fexp.failed.build_failed':
      'The archive could not be put together. Try again, and contact support if it happens again.',
    'firm.fexp.confirm.title': 'Make the archive?',
    'firm.fexp.confirm.contents':
      'It holds the current version of every file (not in the bin) of all the clients you may see, sorted by client, and a manifest with a checksum of each file. Clients you may not see are left out.',
    'firm.fexp.confirm.kept':
      'The archive is kept 7 days and then deleted. The download link is valid 15 minutes, and every download is recorded in the access log.',
    'firm.fexp.confirm.yes': 'Start the export',
    'firm.fexp.confirm.no': 'Cancel',
    'firm.fexp.loadFailed': 'We could not load the export. Please try again later.',
    'firm.fexp.problem': 'That did not work. Please try again.',
    'firm.fexp.partnerOnly': 'Only a partner can export every client\u2019s files.',
    'firm.fexp.gone': 'That archive no longer exists. Make a new one.',
    'firm.fexp.notReady': 'The archive is not ready yet, or it has expired.',
  },
} as const;
