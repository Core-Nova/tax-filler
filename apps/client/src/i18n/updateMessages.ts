/** Text of the "update the app" screen (PV16). Merged into `messages` in messages.ts. */
export const updateMessages = {
  bg: {
    'update.title': 'Нужна е нова версия',
    'update.body': 'Тази версия на приложението вече не се поддържа. Обнови го, за да продължиш.',
    'update.store': 'Обнови приложението',
    'update.reload': 'Презареди страницата',
    'error.client_update_required': 'Обнови приложението, за да продължиш.',
  },
  en: {
    'update.title': 'A new version is needed',
    'update.body': 'This version of the app is no longer supported. Update it to continue.',
    'update.store': 'Update the app',
    'update.reload': 'Reload the page',
    'error.client_update_required': 'Update the app to continue.',
  },
} as const;
