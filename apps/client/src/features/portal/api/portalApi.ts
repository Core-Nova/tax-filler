import type { Api } from '../../../api/client';
import type { ChatState } from '../../chat/model/types';
import type {
  CheckoutLink,
  PortalAway,
  PortalFeedback,
  PortalFeedbackPrompt,
  PortalAccount,
  PortalBranding,
  PortalEntity,
  PortalHome,
  PortalView,
  RecordEnvelope,
  RecordPage,
  UploadRequest,
  UploadTarget,
} from '../model/types';

/** Where a request item's upload goes. */
export interface UploadSlot {
  requestId: string;
  itemId: string;
}

/** What the portal screens need from the BFF portal module (`/api/portal/v1`); tests pass a fake. */
export interface PortalApi {
  /** The to-dos; [view] narrows them to the client group and entity chosen in the header (AF27). */
  home(view?: PortalView): Promise<PortalHome>;
  entities(): Promise<PortalEntity[]>;
  account(): Promise<PortalAccount>;
  /** AF27: the firm's branding; rejects with 404 while the firm has none (or the flag is off). */
  branding(): Promise<PortalBranding>;
  documents(client?: string, cursor?: string | null, entity?: string): Promise<RecordPage>;
  /** Registers the file and returns where to PUT the bytes. */
  uploadTarget(
    slot: UploadSlot,
    file: UploadRequest,
    key: string,
    client?: string,
  ): Promise<UploadTarget>;
  /** PUTs the bytes to the object store address of `uploadTarget` (never through the BFF). */
  putBytes(target: UploadTarget, bytes: Blob): Promise<void>;
  /** Tells the BFF the bytes are stored, so the file is checked and filed against the request item. */
  completeUpload(slot: UploadSlot, fileId: string, client?: string): Promise<RecordEnvelope>;
  messages(client?: string, cursor?: string | null): Promise<RecordPage>;
  sendMessage(
    body: string,
    key: string,
    client?: string,
    threadId?: string,
  ): Promise<RecordEnvelope>;
  /** AF15: the contact's unread count and when the firm last read the chat; rejects (404) while live chat is off. */
  chatState(client?: string): Promise<ChatState>;
  /** AF15: the contact's read marker moves to now. */
  markChatRead(client?: string): Promise<ChatState>;
  /** AF15: where the portal's server-sent chat events are (`GET /api/portal/v1/events`). */
  eventsUrl(): string;
  invoices(cursor?: string | null, view?: PortalView): Promise<RecordPage>;
  invoice(id: string): Promise<RecordEnvelope>;
  pay(id: string): Promise<CheckoutLink>;
  approve(id: string): Promise<RecordEnvelope>;
  /** AF05: whether the lead of the client group is away today (`away` is false while the firm has it off). */
  away(client?: string): Promise<PortalAway>;
  /** AF43: the rating asked for now (one a day at most) and the latest one still open to change. */
  feedbackPrompt(): Promise<PortalFeedbackPrompt>;
  /** AF43: rates a filed job or a firm reply (1 to 5), or changes the rating within 7 days. */
  rateFeedback(id: string, score: number, comment?: string): Promise<PortalFeedback>;
}

const BASE = '/api/portal/v1';
const seg = encodeURIComponent;

function queryOf(client?: string, cursor?: string | null, entity?: string): string {
  const query = new URLSearchParams();
  if (client) query.set('client', client);
  if (entity) query.set('entity', entity);
  if (cursor) query.set('cursor', cursor);
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** The portal API over the shared request layer (retries, CSRF, connection banner). */
export class HttpPortalApi implements PortalApi {
  constructor(
    private readonly api: Api,
    private readonly language: () => string,
  ) {}

  private read<T>(path: string): Promise<T> {
    return this.api.request<T>('GET', `${BASE}${path}`, undefined, { language: this.language() });
  }

  home(view?: PortalView) {
    return this.read<PortalHome>(`/home${queryOf(view?.client, undefined, view?.entity)}`);
  }

  branding() {
    return this.read<PortalBranding>('/branding');
  }

  entities() {
    return this.read<PortalEntity[]>('/entities');
  }

  account() {
    return this.read<PortalAccount>('/account');
  }

  documents(client?: string, cursor?: string | null, entity?: string) {
    return this.read<RecordPage>(`/documents${queryOf(client, cursor, entity)}`);
  }

  uploadTarget(slot: UploadSlot, file: UploadRequest, key: string, client?: string) {
    const path = `/requests/${seg(slot.requestId)}/items/${seg(slot.itemId)}/upload${queryOf(client)}`;
    return this.api.request<UploadTarget>('POST', `${BASE}${path}`, file, {
      idempotencyKey: key,
      language: this.language(),
    });
  }

  async putBytes(target: UploadTarget, bytes: Blob) {
    const res = await fetch(target.uploadUrl, {
      method: 'PUT',
      headers: target.headers ?? {},
      body: bytes,
    });
    if (!res.ok) throw new Error('upload_failed');
  }

  completeUpload(slot: UploadSlot, fileId: string, client?: string) {
    const path = `/requests/${seg(slot.requestId)}/items/${seg(slot.itemId)}/upload/complete${queryOf(client)}`;
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}${path}`,
      { fileId },
      {
        language: this.language(),
      },
    );
  }

  messages(client?: string, cursor?: string | null) {
    return this.read<RecordPage>(`/messages${queryOf(client, cursor)}`);
  }

  sendMessage(body: string, key: string, client?: string, threadId?: string) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/messages${queryOf(client)}`,
      threadId ? { threadId, body } : { body },
      { idempotencyKey: key, language: this.language() },
    );
  }

  chatState(client?: string) {
    return this.read<ChatState>(`/chat${queryOf(client)}`);
  }

  markChatRead(client?: string) {
    return this.api.request<ChatState>('POST', `${BASE}/chat/read${queryOf(client)}`, undefined, {
      language: this.language(),
    });
  }

  eventsUrl() {
    return this.api.urlFor(`${BASE}/events`);
  }

  invoices(cursor?: string | null, view?: PortalView) {
    return this.read<RecordPage>(`/invoices${queryOf(view?.client, cursor, view?.entity)}`);
  }

  invoice(id: string) {
    return this.read<RecordEnvelope>(`/invoices/${seg(id)}`);
  }

  pay(id: string) {
    return this.api.request<CheckoutLink>('POST', `${BASE}/invoices/${seg(id)}/pay`, undefined, {
      language: this.language(),
    });
  }

  away(client?: string) {
    return this.read<PortalAway>(`/away${queryOf(client)}`);
  }

  feedbackPrompt() {
    return this.read<PortalFeedbackPrompt>('/feedback/prompt');
  }

  rateFeedback(id: string, score: number, comment?: string) {
    return this.api.request<PortalFeedback>(
      'PUT',
      `${BASE}/feedback/${seg(id)}`,
      comment ? { score, comment } : { score },
      { language: this.language() },
    );
  }

  approve(id: string) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/approvals/${seg(id)}`,
      { answer: 'approve' },
      { language: this.language() },
    );
  }
}
