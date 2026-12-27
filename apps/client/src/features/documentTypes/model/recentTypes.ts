import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { type TypeBook, isSpecialType, typeOf } from './typeBook';

const RECENT_TYPE_LIMIT = 5;

/** Storage key of a member's or person's recently used types: keys of the registry, never a file or a name. */
export const recentTypesKey = (audience: string, userId: string): string =>
  `tf.documentTypes.recent.${audience}.${userId}`;

/** The stored list, or none when it is missing or not a list of strings. */
export function parseRecentTypes(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === 'string').slice(0, RECENT_TYPE_LIMIT);
  } catch {
    return [];
  }
}

/**
 * The list with the used type first. A type with special data is not remembered: that a health paper was added must not
 * be read off the device by the next person who opens the picker.
 */
export function rememberType(recent: readonly string[], type: DocumentTypeInfo): string[] {
  if (isSpecialType(type)) return [...recent];
  return [type.docType, ...recent.filter((k) => k !== type.docType)].slice(0, RECENT_TYPE_LIMIT);
}

/** The remembered types that still exist, newest first. */
export function recentItems(book: TypeBook, recent: readonly string[]): DocumentTypeInfo[] {
  return recent.flatMap((key) => {
    const type = typeOf(book, key);
    return type && !isSpecialType(type) ? [type] : [];
  });
}
