# Translating the app

The client's Bulgarian and English text lives in `apps/client/src/i18n/*Messages.ts` (merged into one catalogue by
`messages.ts`). A translator or lawyer does not need to edit code: `pnpm i18n:export` writes the text to a file, and
`pnpm i18n:import` puts the edited text back (OP13). No hosted service and no extra dependency are involved.

## Workflow

1. A developer or the owner runs `pnpm i18n:export`. It writes two files with the same content into
   `.i18n-exchange/` (git-ignored): `i18n-exchange-<date>-<time>.xlf` (XLIFF 1.2, source `en`, target `bg`) and
   `.csv` (columns `key,file,en,bg,placeholders`, UTF-8 with a byte order mark so a spreadsheet reads Cyrillic).
   - `--changed-since <git ref>`: only keys whose en or bg text changed since that ref (new keys count).
   - `--missing`: only keys whose Bulgarian text is empty or the same as the English.
   - `--out <folder>`: another output folder.
2. The translator edits only the Bulgarian text (the `<target>` in XLIFF, the `bg` column in the CSV) in a CAT tool
   or a spreadsheet. The key (`resname`) and the English source stay as they are.
3. `pnpm i18n:import <file> --dry-run` prints a table of the changes (key, language, old, new) and writes nothing.
4. `pnpm i18n:import <file>` rewrites only the changed string literals in the right `*Messages.ts` files and runs
   prettier on them. The developer then runs the client tests and commits as usual.

Export followed by import of an unedited file changes nothing (tested). A file may hold only some keys.

## What an import refuses

If any row breaks a rule, the whole import is refused with one line per key, and no file is touched.

| Rule                                                   | Mirrors                                                                       |
| ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Unknown key, or the same key twice                     | the catalogue itself                                                          |
| Placeholders such as `{name}` differ between en and bg | `apps/client/test/catalogue.test.ts` (same placeholders in both languages)    |
| Bulgarian text without a Cyrillic letter               | `apps/client/test/logic.test.ts` (only `lang.switch`, "English", is exempt)   |
| Bulgarian text containing `!`                          | `apps/client/test/logic.test.ts` (no exclamation marks; tone is calm)         |
| Empty text                                             | `apps/client/test/catalogue.test.ts` (no empty text)                          |
| Markup (`<`, `>`) or control characters                | text is plain; the app does not render markup from messages                   |
| English text changed (unless `--allow-source`)         | the English source is the developers' text; with the flag it is rewritten too |
| English text with Cyrillic (with `--allow-source`)     | `apps/client/test/catalogue.test.ts` (three keys are exempt)                  |

In XLIFF, placeholders are wrapped as `<ph id="1">{name}</ph>` and listed in a `<note>`: keep the `{name}` text
exactly. Quotes, `&` and line breaks are escaped by the format; the tool decodes them.

## Notes

- The tool reads the message files as text and replaces only the value literal of a changed key; comments, order
  and other keys stay. A key defined in two files follows the same rule as `messages.ts` (the later definition wins);
  only that one is exported and rewritten.
- Tax-law wording that a lawyer reviews is in the same files, so the same flow applies; the lawyer's changes arrive
  as a reviewable diff.
- The XLIFF file can later be fed to a hosted tool such as Weblate or Tolgee, and its output imported the same way.
  Whether to adopt one is the owner's choice; nothing here depends on it.
- Not covered: the admin panel, the BFF messages and e-mail templates keep their own bg and en text and are not part of this exchange.
- Code: `scripts/i18n-exchange.mjs`, helpers in `scripts/lib/i18n-*.mjs`, tests in `scripts/i18n-exchange.test.mjs`.
