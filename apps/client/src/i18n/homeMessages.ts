/**
 * Text of the home stages, the section-done and reliefs-found screens, the provisional-amount
 * banner and the "Why do we ask?" sheet. Merged into `messages` in messages.ts. `{name}` marks a
 * value the screen puts in.
 */
export const homeMessages = {
  bg: {
    'home.stages': 'Твоята декларация',
    'home.stage.questions': 'Въпроси',
    'home.stage.documents': 'Документи',
    'home.stage.details': 'Твоите данни',
    'home.stage.review': 'Преглед',
    'home.stage.prepared': 'Подготвена декларация',
    'home.state.not_started': 'не е започнато',
    'home.state.in_progress': 'в процес',
    'home.state.done': 'готово',
    'section.doneTitle': 'Готово с „{section}“',
    'section.doneBody': 'Отговорите ти са запазени. Следва: {next}.',
    'section.doneBodyLast': 'Отговорите ти са запазени.',
    'reliefs.title': 'Облекченията, които намерихме',
    'reliefs.body':
      'Според отговорите ти можеш да ползваш тези облекчения. Сумите са предварителни.',
    'reliefs.none':
      'Според отговорите ти не намерихме облекчения. Можеш да се върнеш и да промениш отговор.',
    'reliefs.loadFailed': 'Не успяхме да заредим облекченията. Ще ги видиш в прегледа.',
    'estimate.title': 'Предварителна сума',
    'estimate.note': 'Това е ориентир и ще се промени, докато довършваш декларацията.',
    'help.sheetTitle': 'Защо питаме?',
    'help.close': 'Затвори',
    'interview.keysHint': 'С клавиатурата: цифра избира отговор, Enter продължава.',
  },
  en: {
    'home.stages': 'Your return',
    'home.stage.questions': 'Questions',
    'home.stage.documents': 'Documents',
    'home.stage.details': 'Your details',
    'home.stage.review': 'Review',
    'home.stage.prepared': 'Prepared return',
    'home.state.not_started': 'not started',
    'home.state.in_progress': 'in progress',
    'home.state.done': 'done',
    'section.doneTitle': 'Done with “{section}”',
    'section.doneBody': 'Your answers are saved. Next: {next}.',
    'section.doneBodyLast': 'Your answers are saved.',
    'reliefs.title': 'The reliefs we found',
    'reliefs.body': 'From your answers you can use these reliefs. The amounts are provisional.',
    'reliefs.none': 'From your answers we found no reliefs. You can go back and change an answer.',
    'reliefs.loadFailed': 'We could not load the reliefs. You will see them in the review.',
    'estimate.title': 'Provisional amount',
    'estimate.note': 'This is a guide and will change while you finish the return.',
    'help.sheetTitle': 'Why do we ask?',
    'help.close': 'Close',
    'interview.keysHint': 'With the keyboard: a number picks an answer, Enter continues.',
  },
} as const;
