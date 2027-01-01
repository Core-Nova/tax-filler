import { z } from 'zod';
import { uuid } from './formats.js';

/** Path of one request of a case (N12). */
export const RequestParams = z.object({ id: uuid(), requestId: uuid() });
/** Path of one item of one request. */
export const RequestItemParams = RequestParams.extend({ itemId: uuid() });

/** `DocumentRequestCreate` in bff.yaml: 1 to 20 kinds with an optional short note; unknown fields are refused. */
export const CreateDocumentRequestBody = z
  .object({
    items: z
      .array(
        z
          .object({
            docType: z.string().regex(/^[a-z0-9_]{1,64}$/),
            note: z.string().max(200).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();

/** `DismissRequestItem`: a reason code only, never free text. */
export const DismissItemBody = z
  .object({ reason: z.enum(['dont_have', 'not_applicable', 'other']) })
  .strict();

export type CreateDocumentRequest = z.infer<typeof CreateDocumentRequestBody>;
export type DismissItem = z.infer<typeof DismissItemBody>;
