import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** admin-service's help articles and support requests for the signed-in person (OP08), with their own token. */
export interface HelpSupportClient {
  articles(token: string, lang: string, q: string | undefined): Promise<UpstreamResponse>;
  article(token: string, slug: string, lang: string): Promise<UpstreamResponse>;
  requests(token: string): Promise<UpstreamResponse>;
  request(token: string, id: string): Promise<UpstreamResponse>;
  createRequest(token: string, body: unknown): Promise<UpstreamResponse>;
}

/** admin-service's article editing and support inbox for staff (OP08), with the admin's own token. */
export interface AdminHelpSupportClient {
  allArticles(token: string): Promise<UpstreamResponse>;
  anyArticle(token: string, id: string): Promise<UpstreamResponse>;
  createArticle(token: string, body: unknown): Promise<UpstreamResponse>;
  changeArticle(token: string, id: string, body: unknown): Promise<UpstreamResponse>;
  setArticleStatus(
    token: string,
    id: string,
    action: 'publish' | 'unpublish',
  ): Promise<UpstreamResponse>;
  inbox(token: string, status: string | undefined): Promise<UpstreamResponse>;
  inboxRequest(token: string, id: string): Promise<UpstreamResponse>;
  reply(token: string, id: string, body: unknown): Promise<UpstreamResponse>;
  close(token: string, id: string): Promise<UpstreamResponse>;
}

const part = (value: string) => encodeURIComponent(value);

function call(baseUrl: string, token: string, method: string, path: string, body?: unknown) {
  return callJson({ baseUrl, token, method, path, ...(body !== undefined ? { body } : {}) });
}

export class HttpHelpSupportClient implements HelpSupportClient {
  constructor(private readonly adminUrl: string) {}

  articles(token: string, lang: string, q: string | undefined) {
    const search = new URLSearchParams({ lang });
    if (q) search.set('q', q);
    return call(this.adminUrl, token, 'GET', `/v1/help/articles?${search.toString()}`);
  }
  article(token: string, slug: string, lang: string) {
    return call(this.adminUrl, token, 'GET', `/v1/help/articles/${part(slug)}?lang=${part(lang)}`);
  }
  requests(token: string) {
    return call(this.adminUrl, token, 'GET', '/v1/support/requests');
  }
  request(token: string, id: string) {
    return call(this.adminUrl, token, 'GET', `/v1/support/requests/${part(id)}`);
  }
  createRequest(token: string, body: unknown) {
    return call(this.adminUrl, token, 'POST', '/v1/support/requests', body);
  }
}

export class HttpAdminHelpSupportClient implements AdminHelpSupportClient {
  constructor(private readonly adminUrl: string) {}

  allArticles(token: string) {
    return call(this.adminUrl, token, 'GET', '/v1/admin/help/articles');
  }
  anyArticle(token: string, id: string) {
    return call(this.adminUrl, token, 'GET', `/v1/admin/help/articles/${part(id)}`);
  }
  createArticle(token: string, body: unknown) {
    return call(this.adminUrl, token, 'POST', '/v1/admin/help/articles', body);
  }
  changeArticle(token: string, id: string, body: unknown) {
    return call(this.adminUrl, token, 'PUT', `/v1/admin/help/articles/${part(id)}`, body);
  }
  setArticleStatus(token: string, id: string, action: 'publish' | 'unpublish') {
    return call(this.adminUrl, token, 'POST', `/v1/admin/help/articles/${part(id)}/${action}`);
  }
  inbox(token: string, status: string | undefined) {
    const query = status ? `?status=${part(status)}` : '';
    return call(this.adminUrl, token, 'GET', `/v1/admin/support/requests${query}`);
  }
  inboxRequest(token: string, id: string) {
    return call(this.adminUrl, token, 'GET', `/v1/admin/support/requests/${part(id)}`);
  }
  reply(token: string, id: string, body: unknown) {
    return call(
      this.adminUrl,
      token,
      'POST',
      `/v1/admin/support/requests/${part(id)}/replies`,
      body,
    );
  }
  close(token: string, id: string) {
    return call(this.adminUrl, token, 'POST', `/v1/admin/support/requests/${part(id)}/close`);
  }
}
