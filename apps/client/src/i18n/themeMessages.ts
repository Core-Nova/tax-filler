/**
 * Text of the appearance setting (R07): System, Light or Dark. Merged into `messages` in messages.ts.
 * Tone: "ти", plain and calm.
 */
export const themeMessages = {
  bg: {
    'theme.title': 'Външен вид',
    'theme.body': 'Избери светъл или тъмен вид, или остави приложението да следва телефона ти.',
    'theme.system': 'Като устройството',
    'theme.light': 'Светъл',
    'theme.dark': 'Тъмен',
    'storage.rememberedNote': 'Изборът се помни на това устройство.',
  },
  en: {
    'theme.title': 'Appearance',
    'theme.body': 'Choose a light or a dark look, or let the app follow your device.',
    'theme.system': 'Same as device',
    'theme.light': 'Light',
    'theme.dark': 'Dark',
    'storage.rememberedNote': 'Your choice is remembered on this device.',
  },
} as const;
