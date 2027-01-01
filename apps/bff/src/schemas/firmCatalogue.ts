import { z } from 'zod';
import { uuid } from './formats.js';
import { IdempotencyKey, RecordIdParams } from './firm.js';

export { IdempotencyKey, RecordIdParams };

const Uuid = uuid();
const Key = z.string().regex(/^[a-z][a-z0-9_]{0,59}$/);

/** The jurisdiction of the rule pack the titles come from (CY05); BG until the firm names one. */
const Country = z
  .string()
  .regex(/^[A-Za-z]{2}$/)
  .transform((c) => c.toUpperCase())
  .default('BG');

export const CatalogueQuery = z.object({
  group: Key.optional(),
  q: z.string().max(100).optional(),
});

export const CatalogueKeyParams = z.object({ key: Key });

export const CatalogueDetailQuery = z.object({ country: Country });

/** `POST /service-catalogue/add`: the chosen ready-made services and the language of their names. */
export const AddServicesBody = z
  .object({
    keys: z.array(Key).min(1).max(100),
    language: z.enum(['bg', 'en']).default('bg'),
  })
  .strict();

/** `POST /job-templates/{id}/start`: one-off work for a client on a date. */
export const StartWorkBody = z
  .object({
    clientId: Uuid,
    entityId: Uuid,
    date: z.iso.date(),
    engagementId: Uuid.optional(),
    sendRequest: z.boolean().optional(),
  })
  .strict();

export const JobDocumentRequestBody = z.object({ due: z.iso.date().optional() }).strict();

export const GenerateDeadlinesQuery = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  country: Country,
});

export const DeadlineDecisionBody = z
  .object({
    entityId: uuid(),
    ruleKey: z.string().regex(/^[a-z][a-z0-9_-]{0,59}$/),
    year: z.number().int().min(2020).max(2100),
    notApplicable: z.boolean(),
  })
  .strict();

export const FollowUpsBody = z.object({ keys: z.array(Key).min(1).max(50).optional() }).strict();
