// Types for i18n-catalogue.mjs, used from TypeScript (packages/e2e).
export interface CatalogueEntry {
  value: string;
  file: string;
}
export interface CatalogueRow {
  key: string;
  bg: CatalogueEntry | null;
  en: CatalogueEntry | null;
}
export function loadCatalogue(
  dir: string,
  main?: string,
): { entries: Map<string, CatalogueRow>; problems: string[] };
