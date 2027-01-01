import { z } from 'zod';
import { uuid } from './formats.js';

/** V48: a request to delete the firm (no `clientId`) or one client group; `handover` is the partner's statement. */
export const ErasureRequestBody = z
  .object({ clientId: uuid().optional(), handover: z.enum(['received', 'declined']) })
  .strict();

export const ErasureId = z.object({ id: uuid() });

export const ErasureStatusQuery = z
  .object({
    status: z
      .enum(['requested', 'waiting', 'started', 'completed', 'cancelled', 'expired'])
      .optional(),
  })
  .strict();
