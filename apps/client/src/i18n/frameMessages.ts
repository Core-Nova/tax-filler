/**
 * Text of the questionnaire frame on tablets and desktops: the skip link, the stage list and its
 * drawer, the side panel. Merged into `messages` in messages.ts.
 */
export const frameMessages = {
  bg: {
    'frame.skip': 'Към въпроса',
    'a11y.skipMain': 'Към основното съдържание',
    'frame.stagesOpen': 'Всички стъпки',
    'frame.panel': 'Сума и помощ',
    'frame.noEstimate': 'Първата сума ще покажем, щом разберем за доходите ти.',
    'frame.helpTitle': 'Защо питаме?',
  },
  en: {
    'frame.skip': 'Skip to the question',
    'a11y.skipMain': 'Skip to the main content',
    'frame.stagesOpen': 'All steps',
    'frame.panel': 'Amount and help',
    'frame.noEstimate': 'We will show a first amount once we know your income.',
    'frame.helpTitle': 'Why do we ask?',
  },
} as const;
