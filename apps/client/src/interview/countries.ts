/** A small built-in list for the country picker; the value sent is the ISO 3166-1 alpha-2 code. */
export interface Country {
  code: string;
  bg: string;
  en: string;
}

export const COUNTRIES: Country[] = [
  { code: 'AT', bg: 'Австрия', en: 'Austria' },
  { code: 'BE', bg: 'Белгия', en: 'Belgium' },
  { code: 'BG', bg: 'България', en: 'Bulgaria' },
  { code: 'HR', bg: 'Хърватия', en: 'Croatia' },
  { code: 'CY', bg: 'Кипър', en: 'Cyprus' },
  { code: 'CZ', bg: 'Чехия', en: 'Czechia' },
  { code: 'DK', bg: 'Дания', en: 'Denmark' },
  { code: 'EE', bg: 'Естония', en: 'Estonia' },
  { code: 'FI', bg: 'Финландия', en: 'Finland' },
  { code: 'FR', bg: 'Франция', en: 'France' },
  { code: 'DE', bg: 'Германия', en: 'Germany' },
  { code: 'GR', bg: 'Гърция', en: 'Greece' },
  { code: 'HU', bg: 'Унгария', en: 'Hungary' },
  { code: 'IE', bg: 'Ирландия', en: 'Ireland' },
  { code: 'IT', bg: 'Италия', en: 'Italy' },
  { code: 'LV', bg: 'Латвия', en: 'Latvia' },
  { code: 'LT', bg: 'Литва', en: 'Lithuania' },
  { code: 'LU', bg: 'Люксембург', en: 'Luxembourg' },
  { code: 'MT', bg: 'Малта', en: 'Malta' },
  { code: 'NL', bg: 'Нидерландия', en: 'Netherlands' },
  { code: 'PL', bg: 'Полша', en: 'Poland' },
  { code: 'PT', bg: 'Португалия', en: 'Portugal' },
  { code: 'RO', bg: 'Румъния', en: 'Romania' },
  { code: 'SK', bg: 'Словакия', en: 'Slovakia' },
  { code: 'SI', bg: 'Словения', en: 'Slovenia' },
  { code: 'ES', bg: 'Испания', en: 'Spain' },
  { code: 'SE', bg: 'Швеция', en: 'Sweden' },
  { code: 'GB', bg: 'Обединеното кралство', en: 'United Kingdom' },
  { code: 'US', bg: 'Съединените щати', en: 'United States' },
  { code: 'CH', bg: 'Швейцария', en: 'Switzerland' },
  { code: 'NO', bg: 'Норвегия', en: 'Norway' },
  { code: 'TR', bg: 'Турция', en: 'Türkiye' },
  { code: 'UA', bg: 'Украйна', en: 'Ukraine' },
  { code: 'RS', bg: 'Сърбия', en: 'Serbia' },
  { code: 'MK', bg: 'Северна Македония', en: 'North Macedonia' },
];

export function countryName(code: string, lang: 'bg' | 'en'): string {
  const c = COUNTRIES.find((x) => x.code === code);
  return c ? c[lang] : code;
}

/** Countries whose Bulgarian or English name, or code, contains the query (case-insensitive). */
export function searchCountries(query: string, lang: 'bg' | 'en'): Country[] {
  const q = query.trim().toLowerCase();
  const sorted = [...COUNTRIES].sort((a, b) => a[lang].localeCompare(b[lang], lang));
  if (!q) return sorted;
  return sorted.filter(
    (c) =>
      c.bg.toLowerCase().includes(q) ||
      c.en.toLowerCase().includes(q) ||
      c.code.toLowerCase() === q,
  );
}
