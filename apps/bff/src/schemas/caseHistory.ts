import { z } from 'zod';
import { uuid } from './formats.js';

const Version = z.coerce.number<string>().int().min(0).max(1_000_000);

/** Path of `GET /api/v1/cases/:id/versions/:from/compare/:to` (PV19): whole versions from 0. */
export const CompareParams = z.object({
  id: uuid(),
  from: z
    .string()
    .regex(/^\d{1,7}$/)
    .pipe(Version),
  to: z
    .string()
    .regex(/^\d{1,7}$/)
    .pipe(Version),
});

/** `RestoreRequest` in bff.yaml: the earlier version only; unknown fields are refused. */
export const RestoreBody = z.object({ version: z.number().int().min(0).max(1_000_000) }).strict();

export type Restore = z.infer<typeof RestoreBody>;
