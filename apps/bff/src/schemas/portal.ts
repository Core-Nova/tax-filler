import { z } from 'zod';

/**
 * Request shapes of `/api/portal/v1` (contracts/openapi/bff-firm.yaml, tag `portal`). The BFF bounds sizes and shapes;
 * the owning service validates the rest. Query parameters the contract does not name are dropped.
 */

const Uuid = z.string().uuid();

export const PortalIdParams = z.object({ id: Uuid });
export const PortalItemParams = z.object({ id: Uuid, itemId: Uuid });

/** `client`: the client group, when the contact has more than one. */
export const ClientQuery = z.object({ client: Uuid.optional() });

export const PageQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const ClientPageQuery = PageQuery.merge(ClientQuery);

export const DocumentQuery = ClientPageQuery.extend({ q: z.string().max(200).optional() });

export const UploadBody = z
  .object({
    fileName: z.string().min(1).max(200),
    contentType: z.string().min(1).max(100),
    size: z.number().int().min(1),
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
