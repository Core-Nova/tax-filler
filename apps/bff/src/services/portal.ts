import { randomUUID } from 'node:crypto';
import type { RecordCall, RecordUpstream } from '../clients/records.js';
import {
  HOME_INVOICE_LIMIT,
  HOME_MESSAGE_LIMIT,
  HOME_MESSAGE_PAGES,
  PAYABLE_INVOICE_STATUSES,
  type PortalAccess,
  type PortalAccessStore,
  type PortalAccount,
  type PortalBranding,
  type PortalClaims,
  type PortalEntity,
  type PortalHome,
  type PortalLatest,
  type PortalTodo,
  type UploadTarget,
} from '../models/portal.js';
import type { FirmService, Language } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import {
  NO_ACTION_URLS,
  relayAttemptList,
  relayChargeAnswer,
  type ActionUrlPolicy,
} from './paymentAttempts.js';
import { documentTodos } from '../models/returnDocs.js';
import { rankTodos, splitFirst } from './portalHomeRank.js';
import { brandingOf, filesForContact, pageInView, type PortalView } from './portalView.js';
import { withLabels } from './records.js';

/** Who asks: the contact's own token and claims, their active accesses in the firm, and the label language. */
export interface PortalCaller {
  token: string;
  claims: PortalClaims;
  accesses: PortalAccess[];
  language: Language;
}

/** A composed answer, or a refusal to pass on unchanged. */
export type PortalOutcome<T> = { ok: true; value: T } | { ok: false; response: UpstreamResponse };

/** The client group a request is about, or why there is none (400 `client_required`, 404 `not_found`). */
export type ClientChoice =
  { ok: true; clientId: string } | { ok: false; code: 'client_required' | 'not_found' };

/** Headers the contact may send that are passed on. */
export interface PassedHeaders {
  ifMatch?: string | undefined;
  idempotencyKey?: string | undefined;
}

export interface PortalOptions {
  /** Deadline of each call (2 s). */
  timeoutMs: number;
  now?: () => number;
  /** A new idempotency key when the contact sent none; tests fix it. */
  newKey?: () => string;
  /** OP14: where the address of a payment's customer step may point; unset drops every address. */
  actionUrls?: ActionUrlPolicy;
}

type Row = Record<string, unknown>;
const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const ok = (status: number) => status >= 200 && status < 300;
const refusal = (status: number) => status >= 400 && status < 500 && status !== 401;

/**
 * The client group of a request: the one named (it must be one of the contact's), else the one whose access names the
 * entity, else the contact's only one.
 */
export function chooseClient(
  accesses: PortalAccess[],
  client?: string,
  entityId?: string,
): ClientChoice {
  const clients = [...new Set(accesses.map((a) => a.clientId))];
  if (client)
    return clients.includes(client)
      ? { ok: true, clientId: client }
      : { ok: false, code: 'not_found' };
  const byEntity = entityId ? accesses.find((a) => a.entityIds.includes(entityId)) : undefined;
  if (byEntity) return { ok: true, clientId: byEntity.clientId };
  if (clients.length === 1) return { ok: true, clientId: clients[0] as string };
  return { ok: false, code: 'client_required' };
}

/** `YYYY-MM-DD` of a moment in the firm's time zone, the day the services judge dates by. */
export function dayOf(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia' }).format(at);
}

/** The year of a moment in the firm's time zone (a portal upload goes to this year's folder). */
export function yearOf(at: number): number {
  return Number(
    new Intl.DateTimeFormat('en', { timeZone: 'Europe/Sofia', year: 'numeric' }).format(at),
  );
}

/** A `pay` to-do of each invoice that leaves something to pay (labelled status, no actions: paying is its own route). */
export function payTodos(body: unknown): PortalTodo[] {
  if (!isObject(body) || !Array.isArray(body.items)) return [];
  const todos: PortalTodo[] = [];
  for (const item of body.items as Row[]) {
    const status = item.status as PortalTodo['status'] | undefined;
    if (!status || !PAYABLE_INVOICE_STATUSES.has(status.key) || typeof item.id !== 'string')
      continue;
    const data = isObject(item.data) ? item.data : {};
    if (data.kind === 'credit_note') continue; // `issued`, but there is nothing to pay on it
    const todo: PortalTodo = {
      kind: 'pay',
      id: item.id,
      title: String(data.number ?? ''),
      status,
      actions: [],
    };
    if (typeof data.dueDate === 'string') todo.due = data.dueDate;
    todos.push(todo);
  }
  return todos;
}

/**
 * A `request_item` to-do of each required line still without a file, in the requests that went out (AF09). `id` is the
 * request (the upload route's first segment) and `itemId` the line; `view.client` narrows to one client group.
 */
function requestTodos(body: unknown, view: PortalView = {}): PortalTodo[] {
  if (!isObject(body) || !Array.isArray(body.items)) return [];
  const todos: PortalTodo[] = [];
  for (const request of body.items as Row[]) {
    if (typeof request.id !== 'string' || request.status === 'complete') continue;
    if (view.client && request.clientId !== view.client) continue;
    // AF58: a line to upload (a rejected one too), and one she said comes later as `document_later`
    todos.push(...documentTodos(request));
  }
  return todos;
}

/** The newest message the firm wrote on one page of a chat (oldest first), cut to a short start of the text. */
export function latestLine(body: unknown): PortalLatest | undefined {
  if (!isObject(body) || !Array.isArray(body.items)) return undefined;
  const fromFirm = (body.items as Row[]).filter((item) => {
    const data = isObject(item.data) ? item.data : {};
    return typeof item.id === 'string' && data.authorKind !== 'contact' && data.direction !== 'in';
  });
  const last = fromFirm[fromFirm.length - 1];
  if (!last) return undefined;
  const data = isObject(last.data) ? last.data : {};
  const line: PortalLatest = {
    id: last.id as string,
    preview: String(data.body ?? '').slice(0, 160),
  };
  const sentAt = data.sentAt ?? last.createdAt;
  if (typeof sentAt === 'string') line.sentAt = sentAt;
  return line;
}

/** `nextCursor` of a page, absent on the last one. */
function nextCursorOf(body: unknown): string | undefined {
  return isObject(body) && typeof body.nextCursor === 'string' ? body.nextCursor : undefined;
}

/** The latest of several chats' lines (the one sent last; a line without a time counts as oldest). */
function newestLine(lines: PortalLatest[]): PortalLatest | undefined {
  return lines.reduce<PortalLatest | undefined>(
    (best, line) => (!best || (line.sentAt ?? '') > (best.sentAt ?? '') ? line : best),
    undefined,
  );
}

/** The switcher rows of one client group's entities, narrowed once more to the entities the accesses name. */
export function entityRows(
  body: unknown,
  clientId: string,
  accesses: PortalAccess[],
): PortalEntity[] {
  if (!isObject(body) || !Array.isArray(body.items)) return [];
  const named = accesses.filter((a) => a.clientId === clientId).flatMap((a) => a.entityIds);
  const all = accesses.some((a) => a.clientId === clientId && a.entityIds.length === 0);
  return (body.items as Row[])
    .filter((item) => typeof item.id === 'string' && (all || named.includes(item.id)))
    .map((item) => {
      const row: PortalEntity = { id: item.id as string, clientId, name: String(item.name ?? '') };
      if (typeof item.kind === 'string') row.kind = item.kind;
      return row;
    });
}

/**
 * `/api/portal/v1` (AX13 slice B): every call goes to the owning service with the contact's own token; the service
 * decides (`portal.*` on the record's client group) and its problems come back unchanged.
 */
export class PortalService {
  private readonly now: () => number;
  private readonly newKey: () => string;
  private readonly actionUrls: ActionUrlPolicy;

  constructor(
    private readonly upstream: RecordUpstream,
    private readonly store: PortalAccessStore,
    private readonly options: PortalOptions,
  ) {
    this.now = options.now ?? Date.now;
    this.newKey = options.newKey ?? randomUUID;
    this.actionUrls = options.actionUrls ?? NO_ACTION_URLS;
  }

  /** The contact's active accesses in the firm of their token. */
  accessesOf(claims: PortalClaims): Promise<PortalAccess[]> {
    return this.store.accessesOf(claims.firmId, claims.accountId);
  }

  private call(service: FirmService, caller: PortalCaller, call: Omit<RecordCall, 'timeoutMs'>) {
    return this.upstream.call(service, caller.token, {
      ...call,
      timeoutMs: this.options.timeoutMs,
    });
  }

  private async labelled(
    service: FirmService,
    caller: PortalCaller,
    call: Omit<RecordCall, 'timeoutMs'>,
    type: string,
  ): Promise<UpstreamResponse> {
    const res = await this.call(service, caller, call);
    return ok(res.status) ? { ...res, body: withLabels(res.body, type, caller.language) } : res;
  }

  /**
   * The home: to-dos in rank order (`first` and `waiting`, ranked in `portalHomeRank`) and the latest line from the
   * firm. Each part is read on its own, so one that fails is named in `partial` and the others still answer.
   * `pay` comes from billing-service, `request_item` from work-service (document requests) and `latest` from conversation-service (the other kinds come when their services
   * serve contacts). [view] is the client group and entity chosen in the portal header (AF27).
   */
  async home(caller: PortalCaller, view: PortalView = {}): Promise<PortalHome> {
    const [pay, items, latest] = await Promise.all([
      this.payTodos(caller, view),
      this.requestItemTodos(caller, view),
      this.latestFromFirm(caller, view),
    ]);
    const partial = [
      ...(pay.ok ? [] : ['pay']),
      ...(items.ok ? [] : ['requests']),
      ...(latest.ok ? [] : ['messages']),
    ];
    const todos = [...pay.value, ...items.value];
    const home: PortalHome = { todos: rankTodos(todos), ...splitFirst(todos) };
    if (latest.value) home.latest = latest.value;
    if (partial.length > 0) home.partial = partial;
    return home;
  }

  private async payTodos(
    caller: PortalCaller,
    view: PortalView,
  ): Promise<{ ok: boolean; value: PortalTodo[] }> {
    try {
      const res = await this.labelled(
        'billing',
        caller,
        { method: 'GET', path: `/v1/portal/invoices?limit=${HOME_INVOICE_LIMIT}`, headers: {} },
        'invoices',
      );
      if (ok(res.status)) return { ok: true, value: payTodos(pageInView(res.body, view)) };
      if (refusal(res.status)) return { ok: true, value: [] };
    } catch {
      // timeout or refused connection: the section is partial
    }
    return { ok: false, value: [] };
  }

  /** The open document request lines (work-service; 404 while the flag `firm.document_requests` is off: none). */
  private async requestItemTodos(
    caller: PortalCaller,
    view: PortalView,
  ): Promise<{ ok: boolean; value: PortalTodo[] }> {
    try {
      const res = await this.requests(caller);
      if (ok(res.status)) return { ok: true, value: requestTodos(res.body, view) };
      if (refusal(res.status)) return { ok: true, value: [] };
    } catch {
      // timeout or refused connection: the section is partial
    }
    return { ok: false, value: [] };
  }

  /** The newest message the firm wrote in any of the contact's chats; `ok` false when a chat did not answer. */
  private async latestFromFirm(
    caller: PortalCaller,
    view: PortalView,
  ): Promise<{ ok: boolean; value?: PortalLatest | undefined }> {
    const all = [...new Set(caller.accesses.map((a) => a.clientId))];
    const clients = view.client ? all.filter((id) => id === view.client) : all;
    const answers = await Promise.all(clients.map((clientId) => this.chatLine(caller, clientId)));
    const lines = answers.flatMap((a) => (a.line ? [a.line] : []));
    return { ok: answers.every((a) => a.ok), value: newestLine(lines) };
  }

  /**
   * The firm's newest line in one chat. A chat is read oldest first, so the pages are followed to the last one (at
   * most `HOME_MESSAGE_PAGES`; a longer chat shows the newest line of what was read).
   */
  private async chatLine(
    caller: PortalCaller,
    clientId: string,
  ): Promise<{ ok: boolean; line?: PortalLatest | undefined }> {
    let line: PortalLatest | undefined;
    let cursor: string | undefined;
    try {
      for (let page = 0; page < HOME_MESSAGE_PAGES; page += 1) {
        const more = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
        const res = await this.call('conversation', caller, {
          method: 'GET',
          path: `/v1/messages?client=${clientId}&limit=${HOME_MESSAGE_LIMIT}${more}`,
          headers: {},
        });
        if (!ok(res.status)) return { ok: refusal(res.status), line };
        line = latestLine(res.body) ?? line;
        cursor = nextCursorOf(res.body);
        if (!cursor) break;
      }
    } catch {
      return { ok: false, line };
    }
    return { ok: true, line };
  }

  /** The entities of each client group (practice-service decides); the first refusal is passed on. */
  async entities(caller: PortalCaller): Promise<PortalOutcome<PortalEntity[]>> {
    const clients = [...new Set(caller.accesses.map((a) => a.clientId))];
    const answers = await Promise.all(
      clients.map(async (clientId) => ({
        clientId,
        res: await this.call('practice', caller, {
          method: 'GET',
          path: `/v1/portal/clients/${clientId}/entities`,
          headers: {},
        }),
      })),
    );
    const refused = answers.find((a) => !ok(a.res.status));
    if (refused) return { ok: false, response: refused.res };
    return {
      ok: true,
      value: answers.flatMap((a) => entityRows(a.res.body, a.clientId, caller.accesses)),
    };
  }

  /**
   * The document requests of the contact's client groups (work-service, AF09, flag `firm.document_requests`): the
   * lines to upload to with their kind and period. Answers as the service does (404 while the flag is off).
   */
  requests(caller: PortalCaller): Promise<UpstreamResponse> {
    return this.call('work', caller, { method: 'GET', path: '/v1/portal/requests', headers: {} });
  }

  /**
   * The kind and period the line asks for (AF09): the file is stored under them, so AF12 sorting has nothing to sort.
   * Nothing when the list does not answer or does not hold the line; the upload then goes the old way (to sort).
   */
  private async lineOf(
    caller: PortalCaller,
    target: { clientId: string; requestId: string; itemId: string },
  ): Promise<{ kind?: string; period?: string }> {
    try {
      const res = await this.requests(caller);
      if (!ok(res.status) || !isObject(res.body) || !Array.isArray(res.body.items)) return {};
      const request = (res.body.items as Row[]).find(
        (r) => r.id === target.requestId && r.clientId === target.clientId,
      );
      const line = Array.isArray(request?.lines)
        ? (request.lines as Row[]).find((l) => l.id === target.itemId)
        : undefined;
      const found: { kind?: string; period?: string } = {};
      if (typeof line?.kind === 'string') found.kind = line.kind;
      if (typeof line?.period === 'string') found.period = line.period;
      return found;
    } catch {
      return {};
    }
  }

  /** Registers a portal upload for a requested item with document-service; answers where to PUT the bytes. */
  async upload(
    caller: PortalCaller,
    target: { clientId: string; requestId: string; itemId: string },
    file: { fileName: string; contentType: string; size: number },
    headers: PassedHeaders,
  ): Promise<PortalOutcome<UploadTarget>> {
    const line = await this.lineOf(caller, target);
    const res = await this.call('document', caller, {
      method: 'POST',
      path: '/v1/files',
      headers: { 'idempotency-key': headers.idempotencyKey ?? this.newKey() },
      body: {
        ...line,
        clientId: target.clientId,
        year: yearOf(this.now()),
        name: file.fileName,
        contentType: file.contentType,
        size: file.size,
        source: 'portal',
        shared: true,
        requestId: target.requestId,
        requestItemId: target.itemId,
      },
    });
    if (!ok(res.status) || !isObject(res.body) || !isObject(res.body.upload)) {
      return { ok: false, response: ok(res.status) ? { status: 502, body: undefined } : res };
    }
    const upload = res.body.upload;
    const value: UploadTarget = {
      uploadUrl: String(upload.uploadUrl),
      expiresAt: String(upload.expiresAt),
      fileId: String(res.body.id),
    };
    if (isObject(upload.headers)) value.headers = upload.headers as Record<string, string>;
    return { ok: true, value };
  }

  /**
   * Completes an upload once the bytes are in the object store. The file must be the contact's own upload for this
   * client group, request and item (checked on document-service's own record, read with the contact's token);
   * anything else is a 404 and nothing is completed.
   */
  async completeUpload(
    caller: PortalCaller,
    target: { clientId: string; requestId: string; itemId: string },
    fileId: string,
  ): Promise<UpstreamResponse> {
    const path = `/v1/files/${encodeURIComponent(fileId)}`;
    const found = await this.call('document', caller, { method: 'GET', path, headers: {} });
    if (!ok(found.status)) return found;
    const data = isObject(found.body) && isObject(found.body.data) ? found.body.data : {};
    const mine =
      data.source === 'portal' &&
      data.clientId === target.clientId &&
      data.requestId === target.requestId &&
      data.requestItemId === target.itemId &&
      data.uploadedBy === caller.claims.accountId;
    if (!mine) return { status: 404, body: undefined };
    const res = await this.labelled(
      'document',
      caller,
      { method: 'POST', path: `${path}/complete`, headers: {} },
      'files',
    );
    return ok(res.status) ? { ...res, body: filesForContact(res.body) } : res;
  }

  /** The contact's answer to an approval (work-service: `comment` is its `question`). */
  answer(
    caller: PortalCaller,
    id: string,
    body: { answer: string; comment?: string | undefined },
    headers: PassedHeaders,
  ): Promise<UpstreamResponse> {
    return this.labelled(
      'work',
      caller,
      {
        method: 'POST',
        path: `/v1/approvals/${encodeURIComponent(id)}/answer`,
        headers: headers.ifMatch ? { 'if-match': headers.ifMatch } : {},
        body: body.comment
          ? { answer: body.answer, question: body.comment }
          : { answer: body.answer },
      },
      'approvals',
    );
  }

  /** AF17: the client booking link of work-service (flags `firm.booking` and `firm.calendar`): the contact's own token decides. */
  booking(
    caller: PortalCaller,
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<UpstreamResponse> {
    return this.call('work', caller, {
      method,
      path,
      headers: {},
      ...(body === undefined ? {} : { body }),
    });
  }

  /** AF32: the proposals sent to one client group of the contact (practice-service, flag `firm.proposals`). */
  proposals(caller: PortalCaller, clientId: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/clients/${encodeURIComponent(clientId)}/proposals`;
    return this.call('practice', caller, { method: 'GET', path, headers: {} });
  }

  proposal(caller: PortalCaller, id: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/proposals/${encodeURIComponent(id)}`;
    return this.call('practice', caller, { method: 'GET', path, headers: {} });
  }

  /** The sent fee-change letter of a proposal (practice-service, flag `firm.proposals`); marks nothing viewed. */
  proposalFeeLetter(caller: PortalCaller, id: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/proposals/${encodeURIComponent(id)}/fee-letter`;
    return this.call('practice', caller, { method: 'GET', path, headers: {} });
  }

  /** The sent fee-change letters of one client group of the contact, newest first. */
  feeLetters(caller: PortalCaller, clientId: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/clients/${encodeURIComponent(clientId)}/fee-letters`;
    return this.call('practice', caller, { method: 'GET', path, headers: {} });
  }

  /** V44 adds what a private person's acceptance carries; practice-service checks it. */
  acceptProposal(caller: PortalCaller, id: string, body: object): Promise<UpstreamResponse> {
    const path = `/v1/portal/proposals/${encodeURIComponent(id)}/accept`;
    return this.call('practice', caller, { method: 'POST', path, headers: {}, body });
  }

  /** V44: a private person's contract: the confirmation to keep, and withdrawing from it. */
  contractCopy(caller: PortalCaller, id: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/proposals/${encodeURIComponent(id)}/contract`;
    return this.call('practice', caller, { method: 'GET', path, headers: {} });
  }

  withdrawContract(caller: PortalCaller, id: string, body: object): Promise<UpstreamResponse> {
    const path = `/v1/portal/proposals/${encodeURIComponent(id)}/withdrawal`;
    return this.call('practice', caller, { method: 'POST', path, headers: {}, body });
  }

  declineProposal(caller: PortalCaller, id: string, reason: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/proposals/${encodeURIComponent(id)}/decline`;
    return this.call('practice', caller, { method: 'POST', path, headers: {}, body: { reason } });
  }

  /** The invoices billing-service shows the contact, narrowed to the chosen client group and entity (AF27). */
  async invoices(
    caller: PortalCaller,
    page: string,
    view: PortalView = {},
  ): Promise<UpstreamResponse> {
    const path = `/v1/portal/invoices${page ? `?${page}` : ''}`;
    const res = await this.labelled(
      'billing',
      caller,
      { method: 'GET', path, headers: {} },
      'invoices',
    );
    return ok(res.status) ? { ...res, body: pageInView(res.body, view) } : res;
  }

  /**
   * AF27: the firm's portal branding (practice-service's tokenless read; 404 while the firm has none or the flag is
   * off). The firm is the token's for the portal, the link's for the invitation landing.
   */
  async branding(firmId: string): Promise<PortalOutcome<PortalBranding>> {
    const path = `/v1/public/branding/${encodeURIComponent(firmId)}`;
    const res = await this.upstream.call('practice', '', {
      method: 'GET',
      path,
      headers: {},
      timeoutMs: this.options.timeoutMs,
    });
    if (!ok(res.status)) return { ok: false, response: res };
    return { ok: true, value: brandingOf(res.body) };
  }

  invoice(caller: PortalCaller, id: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/invoices/${encodeURIComponent(id)}`;
    return this.labelled('billing', caller, { method: 'GET', path, headers: {} }, 'invoices');
  }

  pay(caller: PortalCaller, id: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/invoices/${encodeURIComponent(id)}/checkout`;
    return this.call('billing', caller, { method: 'POST', path, headers: {} });
  }

  /** AF40: the saved methods of the contact's client groups and the kinds the firm offers. */
  paymentMethods(caller: PortalCaller): Promise<UpstreamResponse> {
    return this.call('billing', caller, {
      method: 'GET',
      path: '/v1/portal/payment-methods',
      headers: {},
    });
  }

  /** AF40: starts saving a card or a mandate; billing answers the provider's page. */
  savePaymentMethod(
    caller: PortalCaller,
    body: { clientId: string; kind: 'card' | 'direct_debit' },
  ): Promise<UpstreamResponse> {
    return this.call('billing', caller, {
      method: 'POST',
      path: '/v1/portal/payment-methods',
      headers: {},
      body,
    });
  }

  removePaymentMethod(caller: PortalCaller, id: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/payment-methods/${encodeURIComponent(id)}`;
    return this.call('billing', caller, { method: 'DELETE', path, headers: {} });
  }

  /** AF40: pays the invoice with a saved card; the key is the contact's, so a repeat is the same payment. */
  chargeInvoice(
    caller: PortalCaller,
    id: string,
    paymentMethodId: string,
    key: string,
  ): Promise<UpstreamResponse> {
    return this.call('billing', caller, {
      method: 'POST',
      path: `/v1/portal/invoices/${encodeURIComponent(id)}/charges`,
      headers: { 'idempotency-key': key },
      body: { paymentMethodId },
    }).then((res) => relayChargeAnswer(res, this.actionUrls));
  }

  paymentAttempts(caller: PortalCaller, id: string): Promise<UpstreamResponse> {
    const path = `/v1/portal/invoices/${encodeURIComponent(id)}/attempts`;
    return this.call('billing', caller, { method: 'GET', path, headers: {} }).then((res) =>
      relayAttemptList(res, this.actionUrls),
    );
  }

  messages(caller: PortalCaller, clientId: string, page: string): Promise<UpstreamResponse> {
    const path = `/v1/messages?client=${clientId}${page ? `&${page}` : ''}`;
    return this.labelled('conversation', caller, { method: 'GET', path, headers: {} }, 'messages');
  }

  sendMessage(
    caller: PortalCaller,
    to: { threadId?: string | undefined; clientId?: string | undefined },
    text: string,
    headers: PassedHeaders,
  ): Promise<UpstreamResponse> {
    const body = to.threadId
      ? { threadId: to.threadId, body: text }
      : { clientId: to.clientId, body: text };
    return this.labelled(
      'conversation',
      caller,
      {
        method: 'POST',
        path: '/v1/messages',
        headers: { 'idempotency-key': headers.idempotencyKey ?? this.newKey() },
        body,
      },
      'messages',
    );
  }

  /** AF05: whether the lead of the client group is away today (flag `firm.absence_cover` in conversation-service). */
  away(caller: PortalCaller, clientId: string): Promise<UpstreamResponse> {
    const path = `/v1/away?client=${encodeURIComponent(clientId)}`;
    return this.call('conversation', caller, { method: 'GET', path, headers: {} });
  }

  /** AF43: the rating the contact is asked for now (at most one a day) and the latest one still open to change. */
  feedbackPrompt(caller: PortalCaller): Promise<UpstreamResponse> {
    return this.call('conversation', caller, {
      method: 'GET',
      path: '/v1/feedback/prompt',
      headers: {},
    });
  }

  /** AF43: rates a filed job or a firm reply (1 to 5, optional comment), or changes the rating within 7 days. */
  rateFeedback(
    caller: PortalCaller,
    id: string,
    body: { score: number; comment?: string | undefined },
  ): Promise<UpstreamResponse> {
    const path = `/v1/feedback/${encodeURIComponent(id)}`;
    return this.call('conversation', caller, { method: 'PUT', path, headers: {}, body });
  }

  /**
   * The shared files of the client group; `entity` (AF27) narrows them in document-service, which decides access. The
   * firm's internal note on each file is left out (V22, `filesForContact`).
   */
  async documents(
    caller: PortalCaller,
    clientId: string,
    page: string,
    entity?: string,
  ): Promise<UpstreamResponse> {
    const narrowed = entity ? `&entity=${encodeURIComponent(entity)}` : '';
    const path = `/v1/files?client=${clientId}${narrowed}${page ? `&${page}` : ''}`;
    const res = await this.labelled(
      'document',
      caller,
      { method: 'GET', path, headers: {} },
      'files',
    );
    return ok(res.status) ? { ...res, body: filesForContact(res.body) } : res;
  }

  /** The contact as the portal access names them. */
  account(caller: PortalCaller): PortalAccount {
    const first = caller.accesses[0];
    return first ? { contactId: first.contactId } : {};
  }
}
