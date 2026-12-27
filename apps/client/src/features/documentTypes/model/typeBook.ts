import type { DocumentTypeGroup, DocumentTypeInfo, DocumentTypesPage } from '@taxfiller/api-types';

/** The registry of document types, ready to look things up in. */
export interface TypeBook {
  groups: DocumentTypeGroup[];
  items: DocumentTypeInfo[];
  /** By key and by alias (the sorter's `payroll_sheet` is `payroll`). */
  byKey: ReadonlyMap<string, DocumentTypeInfo>;
}

/** Health or criminal data: marked, never remembered as recently used, and opened only on purpose. */
export const isSpecialType = (type: Pick<DocumentTypeInfo, 'sensitivity'>): boolean =>
  type.sensitivity === 'special';

export function makeTypeBook(page: Pick<DocumentTypesPage, 'groups' | 'items'>): TypeBook {
  const byKey = new Map<string, DocumentTypeInfo>();
  for (const item of page.items) {
    for (const alias of item.aliases) byKey.set(alias, item);
  }
  // a type's own key wins over an alias of another
  for (const item of page.items) byKey.set(item.docType, item);
  return { groups: page.groups, items: page.items, byKey };
}

export function typeOf(
  book: TypeBook | undefined,
  key: string | null | undefined,
): DocumentTypeInfo | undefined {
  return key ? book?.byKey.get(key) : undefined;
}

export interface TypeGroup {
  group: DocumentTypeGroup;
  items: DocumentTypeInfo[];
}

/** The groups in display order with their types, empty ones left out. */
export function groupsOf(book: TypeBook): TypeGroup[] {
  return book.groups
    .map((group) => ({ group, items: book.items.filter((i) => i.group === group.key) }))
    .filter((g) => g.items.length > 0);
}
