import { describe, expect, it } from 'vitest';
import { allMessages as messages } from './support/allMessages';

/** Words that only the polite plural uses; a text for "ти" has none of them. */
const POLITE = new Set(
  (
    'ви вие вас ваш ваша ваше ваши вашия вашият вашата вашето вашите сте имате нямате можете искате опитайте изберете ' +
    'въведете проверете напишете добавете вижте прочетете потвърдете отворете свържете изпратете направете заредете ' +
    'здравейте откажете'
  ).split(' '),
);
const isPolite = (text: string) =>
  text
    .toLowerCase()
    .split(/[^а-я]+/u)
    .some((word) => POLITE.has(word));

/** Texts that keep the polite form: an example of a letter to a client and the label the law gives the button. */
const LETTERS = new Set([
  'firm.tpl.bodyHint',
  'plans.withdraw.open',
  'portal.consumer.withdrawStart',
]);

describe('the form of address of the Bulgarian texts (SKILL.md, "Copy")', () => {
  it('knows a polite word when it sees one', () => {
    expect(isPolite('Чака вашия отговор')).toBe(true);
    expect(isPolite('Чака твоя отговор')).toBe(false);
  });

  it('says "ти" in every text of the app', () => {
    const polite = Object.entries(messages.bg as Record<string, string>)
      .filter(([key, text]) => !LETTERS.has(key) && isPolite(text))
      .map(([key, text]) => `${key}: ${text}`);
    expect(polite).toEqual([]);
  });
});
