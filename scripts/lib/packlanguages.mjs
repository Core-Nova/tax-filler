// Pack texts in the pack's languages (CY19). A text of a pack is a LocalText: a map from BCP-47 language tag to text
// (`{ bg: '…', en: '…' }`). Every text must have the pack's default language (the first of `languages` in pack.yaml)
// and no language the header does not declare; tax-engine makes the same check when it loads a pack
// (`PackLanguages`, libs/jurisdiction `LocalText.problems`). This is the check before a commit, on every yaml file of
// a pack folder (the folder's own files: not history/, overlay/ or the scanner templates/).
//
// Which maps are texts: a map whose values are all strings, whose keys all look like language tags, and one of whose
// keys is a declared language, `bg` or `en`. So `{ id: xt, range: '^1' }` is not one ("range" is no tag), and a text
// written only in another undeclared language is not found here (tax-engine's typed check finds it in questions,
// documents, deadlines and messages).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

/** A BCP-47 tag as packs use it: ISO 639 language (2 or 3 letters; qaa-qtz local use), then subtags. */
export const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const HEADER_FILE = 'pack.yaml';

/** The `languages` of a pack.yaml text, or null when it has none or it is not a list of tags. */
export function languagesOf(headerText) {
  const languages = parse(headerText)?.languages;
  if (!Array.isArray(languages) || languages.length === 0) return null;
  return languages.every((l) => typeof l === 'string' && LANGUAGE_TAG.test(l)) ? languages : null;
}

const isMap = (node) => typeof node === 'object' && node !== null && !Array.isArray(node);

function isText(node, declared) {
  const entries = Object.entries(node);
  return (
    entries.length > 0 &&
    entries.every(([k, v]) => typeof v === 'string' && LANGUAGE_TAG.test(k)) &&
    entries.some(([k]) => declared.has(k))
  );
}

/** Every text of a parsed yaml tree, as `[path, text]`, lists walked by index. */
export function textsOf(node, declared, path = '') {
  if (Array.isArray(node)) return node.flatMap((n, i) => textsOf(n, declared, `${path}[${i}]`));
  if (!isMap(node)) return [];
  if (isText(node, declared)) return [[path, node]];
  return Object.entries(node).flatMap(([k, v]) => textsOf(v, declared, path ? `${path}.${k}` : k));
}

/** What is wrong with one text: no (or a blank) default language, an undeclared language, a blank text. */
export function textProblems(where, text, languages) {
  const [defaultLanguage] = languages;
  const problems = [];
  if (!text[defaultLanguage]?.trim())
    problems.push(`${where} has no text in the pack's default language ${defaultLanguage}`);
  for (const [language, value] of Object.entries(text)) {
    if (!languages.includes(language))
      problems.push(`${where} has a text in ${language}, which the pack does not declare`);
    else if (language !== defaultLanguage && !value.trim())
      problems.push(`${where} has a blank text in ${language}`);
  }
  return problems;
}

/** Every language problem of the pack folder [dir] (label: `BG/2026`), from its pack.yaml `languages`. */
export function languageProblems(dir, label) {
  const headerFile = join(dir, HEADER_FILE);
  if (!existsSync(headerFile)) return [];
  const languages = languagesOf(readFileSync(headerFile, 'utf8'));
  if (!languages)
    return [`${label}: ${HEADER_FILE} languages must be a list of BCP-47 language tags`];
  const declared = new Set([...languages, 'bg', 'en']);
  const files = readdirSync(dir).filter((name) => name.endsWith('.yaml') && name !== HEADER_FILE);
  return files.sort().flatMap((name) => {
    let tree;
    try {
      tree = parse(readFileSync(join(dir, name), 'utf8'), { merge: true, maxAliasCount: -1 });
    } catch (error) {
      return [`${label}: ${name} is not valid yaml: ${error.message}`];
    }
    return textsOf(tree, declared).flatMap(([path, text]) =>
      textProblems(`${label}: ${name} ${path}`, text, languages),
    );
  });
}
