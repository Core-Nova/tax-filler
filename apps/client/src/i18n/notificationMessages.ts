/**
 * Text of the person's notification settings (O06): the grid of notices by channel and the push switch on a phone. The
 * notice names come from the server in the person's language. Merged into `messages` in messages.ts. Tone: "ти", plain
 * and calm; no exclamation marks.
 */
export const notificationMessages = {
  bg: {
    'notif.title': 'Известия',
    'notif.intro':
      'Избери за кои неща да ти пишем и къде. Текстът на известията е общ и не съдържа лични данни.',
    'notif.back': 'Назад към профила',
    'notif.loadFailed': 'Не успяхме да заредим настройките.',
    'notif.save': 'Запази',
    'notif.saved': 'Запазено.',
    'notif.saveFailed': 'Не успяхме да запазим промените. Опитай отново.',
    'notif.locked': 'Тези известия са за сигурността ти и не могат да се изключат.',
    'notif.on': 'вкл.',
    'notif.off': 'изкл.',
    'notif.channel.in_app': 'В приложението',
    'notif.channel.push': 'На телефона',
    'notif.channel.email': 'По имейл',
    'notif.push.title': 'Известия на този телефон',
    'notif.push.intro': 'Включи известията, за да виждаш на телефона, когато нещо е готово.',
    'notif.push.on': 'Известията на този телефон са включени.',
    'notif.push.enable': 'Включи известията',
    'notif.push.disable': 'Изключи известията на този телефон',
    'notif.push.done': 'Готово. Известията са включени.',
    'notif.push.denied': 'Телефонът не разреши известията. Можеш да ги разрешиш от настройките му.',
    'notif.push.failed': 'Не успяхме да включим известията. Опитай по-късно.',
    'account.notifications.title': 'Известия',
    'account.notifications.intro':
      'Какво да ти съобщаваме и къде: в приложението, на телефона или по имейл.',
    'account.notifications.open': 'Настройки на известията',
  },
  en: {
    'notif.title': 'Notifications',
    'notif.intro':
      'Choose what we tell you about and where. The text of a notice is generic and holds no personal data.',
    'notif.back': 'Back to your account',
    'notif.loadFailed': 'We could not load the settings.',
    'notif.save': 'Save',
    'notif.saved': 'Saved.',
    'notif.saveFailed': 'We could not save the changes. Try again.',
    'notif.locked': 'These notices protect your account and cannot be switched off.',
    'notif.on': 'on',
    'notif.off': 'off',
    'notif.channel.in_app': 'In the app',
    'notif.channel.push': 'On your phone',
    'notif.channel.email': 'By e-mail',
    'notif.push.title': 'Notifications on this phone',
    'notif.push.intro': 'Turn notifications on to see on your phone when something is ready.',
    'notif.push.on': 'Notifications are on for this phone.',
    'notif.push.enable': 'Turn on notifications',
    'notif.push.disable': 'Turn off notifications on this phone',
    'notif.push.done': 'Done. Notifications are on.',
    'notif.push.denied':
      'The phone did not allow notifications. You can allow them in its settings.',
    'notif.push.failed': 'We could not turn notifications on. Try again later.',
    'account.notifications.title': 'Notifications',
    'account.notifications.intro':
      'What we tell you about and where: in the app, on your phone or by e-mail.',
    'account.notifications.open': 'Notification settings',
  },
};
