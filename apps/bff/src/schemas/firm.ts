import { z } from 'zod';

/**
 * Request shapes of `/api/firm/v1` (contracts/openapi/bff-firm.yaml). The BFF bounds sizes and shapes; the owning
 * service validates the record fields themselves. Query parameters the contract does not name are dropped.
 */

const Uuid = z.string().uuid();
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const RecordIdParams = z.object({ id: Uuid });

export const ListQuery = z.object({
  q: z.string().max(200).optional(),
  sort: z
    .string()
    .regex(/^-?[A-Za-z][A-Za-z0-9_]{0,38}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
  status: z
    .string()
    .regex(/^[a-z0-9_-]+(,[a-z0-9_-]+)*$/)
    .max(200)
    .optional(),
  assignee: z.union([z.literal('me'), Uuid]).optional(),
  client: Uuid.optional(),
  entity: Uuid.optional(),
  /** Powers of attorney and KEP certificates that run out within this many days (or already did). */
  expiringWithin: z.coerce.number().int().min(0).max(3650).optional(),
  /** The holder of a KEP certificate (a member's account id or a contact). */
  holder: Uuid.optional(),
});

export const HistoryQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** A record's own fields (create) or a JSON Merge Patch of them (edit): an object; the service checks the fields. */
export const RecordBody = z.record(z.unknown());

export const TransitionBody = z
  .object({ to: z.string().min(1).max(60), input: z.record(z.unknown()).optional() })
  .strict();

/** `POST /proposals/{id}/send`: the cover text (to the e-signature provider only) and how the signer is reached. */
export const SendProposalBody = z
  .object({
    message: z.string().max(1000).optional(),
    channel: z.enum(['portal', 'email']).optional(),
  })
  .strict();

export const BulkBody = z
  .object({
    ids: z.array(Uuid).min(1).max(200),
    action: z.string().min(1).max(60),
    input: z.record(z.unknown()).optional(),
  })
  .strict();

/** `If-Match: "<version>"` (also `7` or `W/"7"`, as the services accept). */
export const IfMatch = z.string().regex(/^(W\/)?"?\d{1,10}"?$/);

/** A client-made UUID (the services key their idempotency records on it). */
export const IdempotencyKey = Uuid;

export const PlannerQuery = z.object({
  week: z
    .string()
    .regex(/^\d{4}-W\d{2}$/)
    .optional(),
});

export const SearchQuery = z.object({ q: z.string().trim().min(2).max(200) });

export const ReportParams = z.object({ name: z.string().regex(/^[a-z0-9-]{1,60}$/) });

export const ReportQuery = z.object({
  from: IsoDate.optional(),
  to: IsoDate.optional(),
  client: Uuid.optional(),
  member: Uuid.optional(),
});

const ChecklistItem = z.object({ text: z.string().min(1).max(200), done: z.boolean() }).strip();

/** A job's checklist as saved: the steps (at most 50); who ticked a step and when is the service's to set. */
export const ChecklistBody = z.object({ items: z.array(ChecklistItem).max(50) }).strict();

/** `service:type:id` of the record a comment thread belongs to. */
export const RecordRef = z.string().regex(/^[a-z]+:[a-z-]+:[0-9a-f-]{36}$/);

export const CommentsQuery = z.object({
  record: RecordRef,
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const CommentBody = z
  .object({
    record: RecordRef,
    body: z.string().min(1).max(5000),
    mentions: z.array(Uuid).max(20).optional(),
  })
  .strict();
