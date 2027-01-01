import { z } from 'zod';
import { uuid, wholeNumber } from './formats.js';

/**
 * Request shapes of `/api/portal/v1` (contracts/openapi/bff-firm.yaml, tag `portal`). The BFF bounds sizes and shapes;
 * the owning service validates the rest. Query parameters the contract does not name are dropped.
 */

const Uuid = uuid();

export const PortalIdParams = z.object({ id: Uuid });
export const PortalItemParams = z.object({ id: Uuid, itemId: Uuid });

/** `client`: the client group, when the contact has more than one. */
export const ClientQuery = z.object({ client: Uuid.optional() });

export const PageQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const ClientPageQuery = PageQuery.extend(ClientQuery.shape);

/** AF27: `entity`, the entity the contact chose in the portal header; a filter, the services decide access. */
export const EntityQuery = z.object({ entity: Uuid.optional() });

export const DocumentQuery = ClientPageQuery.extend({ q: z.string().max(200).optional() }).extend(
  EntityQuery.shape,
);

/** AF27: the invoices (and the home's `pay` to-dos) of the chosen client group and entity. */
export const InvoiceQuery = ClientPageQuery.extend(EntityQuery.shape);
export const HomeQuery = ClientQuery.extend(EntityQuery.shape);

/** AF27: the firm whose branding the invitation landing shows. */
export const FirmParams = z.object({ firmId: Uuid });

export const UploadBody = z
  .object({
    fileName: z.string().min(1).max(200),
    contentType: z.string().min(1).max(100),
    size: wholeNumber().min(1),
  })
  .strict();

/** The file whose bytes were PUT to the address `upload` gave. */
export const CompleteUploadBody = z.object({ fileId: Uuid }).strict();

/** AF43: the one-tap rating (1 to 5) and an optional short comment (conversation-service seals it). */
export const FeedbackBody = z
  .object({
    score: z.number().int().min(1).max(5),
    comment: z.string().max(500).optional(),
  })
  .strict();

export const ApprovalAnswerBody = z
  .object({
    answer: z.enum(['approve', 'question']),
    comment: z.string().max(2000).optional(),
  })
  .strict()
  .refine((b) => b.answer !== 'question' || (b.comment ?? '').trim() !== '', {
    path: ['comment'],
  });

export const MessageBody = z
  .object({
    threadId: Uuid.optional(),
    entityId: Uuid.optional(),
    body: z.string().min(1).max(5000),
  })
  .strict();

/** The event stream resume point (`<ms>-<event id>`). */
export const LastEventId = z.string().regex(/^\d{1,15}-[A-Za-z0-9-]{1,64}$/);
