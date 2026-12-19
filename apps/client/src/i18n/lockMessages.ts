/**
 * Text of the phone lock (R02): the lock screen, the biometric prompt and the setting. Merged into `messages` in
 * messages.ts. Tone: "ти", plain and calm. No personal data in any of it: the same words show in the app switcher.
 */
export const lockMessages = {
  bg: {
    'lock.appName': 'Данък',
    'lock.title': 'Приложението е заключено',
    'lock.body': 'Потвърди, че си ти, за да продължиш. Данните ти не са се променили.',
    'lock.reason': 'Потвърди, че си ти, за да отключиш приложението',
    'lock.unlock': 'Отключи',
    'lock.failed': 'Не успяхме да те разпознаем. Опитай отново или влез наново.',
    'lock.notEnrolled':
      'На това устройство няма отпечатък, лице или код за отключване. Влез наново, за да продължиш.',
    'lock.signInAgain': 'Влез наново',
    'lock.setting.title': 'Заключване на приложението',
    'lock.setting.body':
      'След минута извън приложението го отключваш с отпечатък, лице или кода на телефона. Можеш винаги да влезеш наново.',
    'lock.setting.on': 'Включено',
    'lock.setting.off': 'Изключено',
  },
  en: {
    'lock.appName': 'Danak',
    'lock.title': 'The app is locked',
    'lock.body': 'Confirm it is you to continue. Your data has not changed.',
    'lock.reason': 'Confirm it is you to unlock the app',
    'lock.unlock': 'Unlock',
    'lock.failed': 'We could not recognise you. Try again or sign in again.',
    'lock.notEnrolled':
      'This device has no fingerprint, face or code to unlock with. Sign in again to continue.',
    'lock.signInAgain': 'Sign in again',
    'lock.setting.title': 'Lock the app',
    'lock.setting.body':
      'After a minute away from the app you unlock it with a fingerprint, your face or the phone code. You can always sign in again instead.',
    'lock.setting.on': 'On',
    'lock.setting.off': 'Off',
  },
} as const;
