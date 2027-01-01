/**
 * Text of the page of the unsubscribe link in e-mail (U11, `/email/unsubscribe?token=`). Category names come from
 * `emailPrefs.*` (notificationMessages.ts). Loaded with the page (settingsCatalog.ts). Drafts pending native review.
 */
export const emailUnsubscribeMessages = {
  bg: {
    'emailUnsub.title': 'Спиране на имейли',
    'emailUnsub.loading': 'Проверяваме връзката.',
    'emailUnsub.subscribed': 'Получаваш имейли от вида „{category}“.',
    'emailUnsub.alreadyOff': 'Вече не получаваш имейли от вида „{category}“.',
    'emailUnsub.stop': 'Спри тези имейли',
    'emailUnsub.done': 'Готово: повече няма да получаваш имейли от вида „{category}“.',
    'emailUnsub.kept':
      'Имейлите за сигурност и за услугата идват винаги. Можеш да промениш избора си в профила, раздел „Имейл“.',
    'emailUnsub.unavailable':
      'Спирането на имейли от връзка още не е включено. Промени избора си в профила.',
  },
  en: {
    'emailUnsub.title': 'Stop e-mails',
    'emailUnsub.loading': 'Checking the link.',
    'emailUnsub.subscribed': 'You get “{category}” e-mails.',
    'emailUnsub.alreadyOff': 'You no longer get “{category}” e-mails.',
    'emailUnsub.stop': 'Stop these e-mails',
    'emailUnsub.done': 'Done: you will no longer get “{category}” e-mails.',
    'emailUnsub.kept':
      'Security and service e-mails always come. You can change your choice in your account, section “E-mail”.',
    'emailUnsub.unavailable':
      'Stopping e-mails from a link is not switched on yet. Change your choice in your account.',
  },
} as const;
