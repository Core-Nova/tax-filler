import { z } from 'zod';
import { uuid } from './formats.js';

/**
 * Request shapes of the firm's payroll routes (TX18, contracts/openapi/bff-firm.yaml). The BFF bounds sizes and shapes;
 * accounting-service validates the fields, tax-engine the codes and amounts.
 */

const Uuid = uuid();
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const Cursor = z.string().max(200);
const Limit = z.coerce.number().int().min(1).max(100);

const ListQuery = z.object({
  client: Uuid.optional(),
  entity: Uuid.optional(),
  limit: Limit.optional(),
  cursor: Cursor.optional(),
});
const Recorded = z.literal('recorded').optional();

export const PersonListQuery = ListQuery.extend({
  status: z.enum(['active', 'archived']).optional(),
});

/** Contracts and civil payments take the same filters. */
export const ContractListQuery = ListQuery.extend({
  person: Uuid.optional(),
  month: Month.optional(),
  status: Recorded,
});

export const AbsenceListQuery = ContractListQuery.extend({ contract: Uuid.optional() });

export const RunListQuery = ListQuery.extend({
  status: z.enum(['open', 'checked', 'approved', 'closed', 'filed']).optional(),
});

export const PayrollInputParams = z.object({ id: Uuid, contractId: Uuid });
export const PayslipParams = z.object({ id: Uuid, ref: Uuid });

/** Which close to read; without it the service answers the last one, or the last computation of an open month. */
export const RevisionQuery = z.object({
  revision: z.coerce.number().int().min(1).max(100_000).optional(),
});

export const PayrollLayoutQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

/** The months of one employer; the open ones are read one by one, so a page is at most a year. */
export const PayrollMonthsQuery = z.object({
  entity: Uuid,
  limit: z.coerce.number().int().min(1).max(12).default(12),
  cursor: Cursor.optional(),
});

export const PayrollPeriodParams = z.object({ period: Month });
