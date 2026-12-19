import type { Language } from '../../../i18n/messages';

const TEXT = {
  bg: {
    title: 'Нещо се обърка',
    body: 'Екранът не можа да се покаже. Данните ти са в безопасност. Опитай отново.',
    retry: 'Опитай отново',
  },
  en: {
    title: 'Something went wrong',
    body: 'The screen could not be shown. Your data is safe. Please try again.',
    retry: 'Try again',
  },
} as const;

/** The apology of the error boundary, in the person's language (the boundary must not depend on the message catalogue). */
export const fallbackText = (lang: Language) => TEXT[lang === 'bg' ? 'bg' : 'en'];
