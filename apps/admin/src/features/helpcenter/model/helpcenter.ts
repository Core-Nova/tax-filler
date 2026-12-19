import type { components } from '@taxfiller/api-types';

import { ApiError } from '../../../api/http';

/** The shapes of `/api/admin/help/articles*` and `/api/admin/support/requests*` (contracts/openapi/bff.yaml, OP08). */
export type ArticleSummary = components['schemas']['HelpArticleSummary'];
export type Article = components['schemas']['HelpArticle'];
export type NewArticle = components['schemas']['NewHelpArticle'];
export type ArticleChange = components['schemas']['HelpArticleChange'];
export type InboxRow = components['schemas']['AdminSupportRequestSummary'];
export type InboxRequest = components['schemas']['AdminSupportRequest'];
export type SupportStatus = components['schemas']['SupportStatus'];
export type SupportCategory = components['schemas']['SupportCategory'];
export type Language = Article['language'];

export const LANGUAGE_LABELS: Record<Language, string> = { bg: 'Bulgarian', en: 'English' };

export const STATUS_LABELS: Record<SupportStatus, string> = {
  open: 'Waiting for an answer',
  answered: 'Answered',
  closed: 'Closed',
};

export const CATEGORY_LABELS: Record<SupportCategory, string> = {
  account: 'Account and sign-in',
  documents: 'Documents',
  filing: 'Filing the return',
  payments: 'Payments',
  other: 'Something else',
};

/** The same rule admin-service applies: lower case words joined by `-`. */
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The fields of the article form, all as typed. */
export interface ArticleForm {
  slug: string;
  language: Language;
  category: string;
  title: string;
  body: string;
}

export const EMPTY_FORM: ArticleForm = {
  slug: '',
  language: 'bg',
  category: '',
  title: '',
  body: '',
};

/** What is wrong with the form in words, or undefined when admin-service should accept it. */
export function formProblem(form: ArticleForm): string | undefined {
  if (!SLUG.test(form.slug) || form.slug.length > 80) {
    return 'The address must be lower case words joined by "-", such as upload-a-document.';
  }
  if (!SLUG.test(form.category) || form.category.length > 40) {
    return 'The category must be lower case words joined by "-", such as documents.';
  }
  if (!form.title.trim() || form.title.length > 200) return 'The title needs 1 to 200 characters.';
  if (!form.body.trim() || form.body.length > 20000) return 'The text needs 1 to 20000 characters.';
  return undefined;
}

export function formOf(article: Article): ArticleForm {
  return {
    slug: article.slug,
    language: article.language,
    category: article.category,
    title: article.title,
    body: article.body,
  };
}

const PROBLEMS: Record<string, string> = {
  staff_role_required: 'Your role cannot use this section.',
  permission_missing: 'Your role cannot do this.',
  second_factor_required: 'Sign in again with a second factor to use this section.',
  not_found: 'Help and support are not switched on in this environment (flag support.help_center).',
  article_not_found: 'That article does not exist.',
  article_exists: 'An article with this address and language already exists.',
  request_not_found: 'That request does not exist.',
  request_closed: 'The request is closed; it cannot be answered any more.',
  invalid_slug: 'The address is not valid.',
  invalid_category: 'The category is not valid.',
  invalid_title: 'The title is not valid.',
  invalid_body: 'The text is not valid.',
  invalid_message: 'The answer needs 1 to 4000 characters.',
  validation_failed: 'Some fields are not valid.',
  upstream_unavailable: 'The admin service is not reachable.',
};

export function helpProblemText(error: unknown): string {
  if (error instanceof ApiError)
    return PROBLEMS[error.code] ?? `The request failed (${error.code}).`;
  return 'The admin service is not reachable.';
}

/** A time as day and minute in the browser's zone, for lists. */
export function when(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}
