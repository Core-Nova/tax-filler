import type { components } from '@taxfiller/api-types';

import { api } from '../../../api/http';
import type {
  Article,
  ArticleChange,
  ArticleSummary,
  InboxRequest,
  InboxRow,
  NewArticle,
  SupportStatus,
} from '../model/helpcenter';

type ArticleList = components['schemas']['AdminHelpArticleList'];
type InboxList = components['schemas']['AdminSupportRequestList'];

const article = (id: string) => `/api/admin/help/articles/${encodeURIComponent(id)}`;
const request = (id: string) => `/api/admin/support/requests/${encodeURIComponent(id)}`;

export async function listArticles(): Promise<ArticleSummary[]> {
  return (await api<ArticleList>('/api/admin/help/articles')).articles;
}

export function getArticle(id: string): Promise<Article> {
  return api<Article>(article(id));
}

export function createArticle(body: NewArticle): Promise<Article> {
  return api<Article>('/api/admin/help/articles', { method: 'POST', body });
}

export function changeArticle(id: string, body: ArticleChange): Promise<Article> {
  return api<Article>(article(id), { method: 'PUT', body });
}

export function setArticleStatus(id: string, action: 'publish' | 'unpublish'): Promise<Article> {
  return api<Article>(`${article(id)}/${action}`, { method: 'POST' });
}

export async function listInbox(status: SupportStatus): Promise<InboxRow[]> {
  return (await api<InboxList>(`/api/admin/support/requests?status=${status}`)).requests;
}

export function getRequest(id: string): Promise<InboxRequest> {
  return api<InboxRequest>(request(id));
}

export function replyToRequest(id: string, message: string): Promise<InboxRequest> {
  return api<InboxRequest>(`${request(id)}/replies`, { method: 'POST', body: { message } });
}

export function closeRequest(id: string): Promise<InboxRequest> {
  return api<InboxRequest>(`${request(id)}/close`, { method: 'POST' });
}
