import type { AdminHelpSupportClient, HelpSupportClient } from '../clients/helpSupport.js';
import type { ArticleChange, NewArticle, NewSupportRequest } from '../schemas/helpSupport.js';
import type { UpstreamResponse } from '../upstream.js';
import { type AdminArea, mayUse } from './adminAccess.js';
import type { AdminPrincipal } from './adminProxy.js';

/**
 * Help articles and the person's own support requests (OP08): forwards with the caller's own token. admin-service
 * decides (owner = token `sub`, in person) and answers 404 while the flag `support.help_center` is off.
 */
export class HelpSupportService {
  constructor(private readonly client: HelpSupportClient) {}

  articles(token: string, lang: string, q: string | undefined) {
    return this.client.articles(token, lang, q?.trim() || undefined);
  }
  article(token: string, slug: string, lang: string) {
    return this.client.article(token, slug, lang);
  }
  requests(token: string) {
    return this.client.requests(token);
  }
  request(token: string, id: string) {
    return this.client.request(token, id);
  }
  createRequest(token: string, body: NewSupportRequest) {
    return this.client.createRequest(token, body);
  }
}

/** The BFF's own role check refused: the same deny reason the services give. */
const FORBIDDEN: UpstreamResponse = { status: 403, body: { code: 'staff_role_required' } };

/**
 * Article editing (ADMIN) and the support inbox (SUPPORT, ADMIN) in the admin panel (OP08): the BFF's role check first,
 * then admin-service with the admin's own token, which checks again.
 */
export class AdminHelpSupportService {
  constructor(private readonly client: AdminHelpSupportClient) {}

  articles(who: AdminPrincipal) {
    return this.guard(who, 'help', () => this.client.allArticles(who.token));
  }
  article(who: AdminPrincipal, id: string) {
    return this.guard(who, 'help', () => this.client.anyArticle(who.token, id));
  }
  createArticle(who: AdminPrincipal, body: NewArticle) {
    return this.guard(who, 'help', () => this.client.createArticle(who.token, body));
  }
  changeArticle(who: AdminPrincipal, id: string, body: ArticleChange) {
    return this.guard(who, 'help', () => this.client.changeArticle(who.token, id, body));
  }
  setArticleStatus(who: AdminPrincipal, id: string, action: 'publish' | 'unpublish') {
    return this.guard(who, 'help', () => this.client.setArticleStatus(who.token, id, action));
  }
  inbox(who: AdminPrincipal, status: string | undefined) {
    return this.guard(who, 'support', () => this.client.inbox(who.token, status));
  }
  inboxRequest(who: AdminPrincipal, id: string) {
    return this.guard(who, 'support', () => this.client.inboxRequest(who.token, id));
  }
  reply(who: AdminPrincipal, id: string, message: string) {
    return this.guard(who, 'support', () => this.client.reply(who.token, id, { message }));
  }
  close(who: AdminPrincipal, id: string) {
    return this.guard(who, 'support', () => this.client.close(who.token, id));
  }

  private guard(who: AdminPrincipal, area: AdminArea, call: () => Promise<UpstreamResponse>) {
    return mayUse(who.roles, area) ? call() : Promise.resolve(FORBIDDEN);
  }
}
