import type { MessageKey } from '../../../i18n/messages';

/** The three documents every visitor can read signed out (V08); the BFF serves more, the app links these. */
export const LEGAL_DOCUMENTS = ['terms', 'privacy', 'cookies'] as const;
export type LegalDocumentKey = (typeof LEGAL_DOCUMENTS)[number];

export const isLegalDocument = (value: unknown): value is LegalDocumentKey =>
  typeof value === 'string' && (LEGAL_DOCUMENTS as readonly string[]).includes(value);

const TITLES: Record<LegalDocumentKey, MessageKey> = {
  terms: 'legal.terms',
  privacy: 'legal.privacy',
  cookies: 'legal.cookies',
};

export const legalTitle = (document: LegalDocumentKey): MessageKey => TITLES[document];

export const legalPath = (document: LegalDocumentKey): string => `/legal/${document}`;

/** The file names of the Markdown texts (docs/legal) and the document each one is, for links between the texts. */
const FILE_DOCUMENTS: Record<string, LegalDocumentKey> = {
  'terms-of-service': 'terms',
  'privacy-notice': 'privacy',
  'cookie-notice': 'cookies',
};

export type LinkTarget =
  { kind: 'route'; path: string } | { kind: 'external'; url: string } | { kind: 'none' };

/**
 * Where a link of a legal text may lead: web and mail addresses open outside the app, a link to another legal text
 * (`privacy-notice.en.md`) opens its page, and everything else (scripts, files, unknown paths) is shown as plain text.
 */
export function linkTarget(href: string): LinkTarget {
  const url = href.trim();
  if (/^(https?:\/\/|mailto:)/i.test(url)) return { kind: 'external', url };
  const file = /^([a-z-]+)\.(?:bg|en)\.md(?:#.*)?$/i.exec(url);
  const document = file?.[1] ? FILE_DOCUMENTS[file[1].toLowerCase()] : undefined;
  return document ? { kind: 'route', path: legalPath(document) } : { kind: 'none' };
}
