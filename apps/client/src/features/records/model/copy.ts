import { type Language, messages } from '../../../i18n/messages';

/** Text for a key built at run time (`record.action.<key>`); undefined when there is no copy for it. */
export function copyOrUndefined(lang: Language, key: string): string | undefined {
  return (messages[lang] as Record<string, string>)[key];
}

/** Text for a key, with `{name}` values put in; the key itself when the copy is missing. */
export function copy(lang: Language, key: string, values: Record<string, string> = {}): string {
  const text = copyOrUndefined(lang, key) ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? '');
}
