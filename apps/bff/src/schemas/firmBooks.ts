import { z } from 'zod';
import { uuid } from './formats.js';

/**
 * Request shapes of the firm's bookkeeping routes (TX29, contracts/openapi/bff-firm.yaml). The BFF bounds sizes and
 * shapes; accounting-service validates the fields and decides.
 */

const Uuid = uuid();
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const Year = z.coerce.number().int().min(1990).max(2999);
const Paging = {
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
};
const Owner = { client: Uuid.optional(), entity: Uuid.optional() };

export const BookAccountListQuery = z.object({
  ...Owner,
  status: z.enum(['active', 'closed']).optional(),
  type: z.enum(['asset', 'liability', 'equity', 'income', 'expense']).optional(),
  role: z.enum(['cash', 'bank', 'receivable', 'payable', 'result']).optional(),
  q: z.string().max(100).optional(),
  ...Paging,
});

export const BookEntryListQuery = z.object({
  ...Owner,
  status: z.enum(['draft', 'posted']).optional(),
  source: z
    .enum([
      'manual',
      'import',
      'vat_entry',
      'payroll_run',
      'bank',
      'depreciation',
      'asset_disposal',
      'year_close',
    ])
    .optional(),
  account: Uuid.optional(),
  from: IsoDate.optional(),
  to: IsoDate.optional(),
  q: z.string().max(100).optional(),
  ...Paging,
});

export const BankMovementListQuery = z.object({
  ...Owner,
  status: z.enum(['open', 'partly', 'matched', 'ignored']).optional(),
  account: Uuid.optional(),
  statement: Uuid.optional(),
  from: IsoDate.optional(),
  to: IsoDate.optional(),
  ...Paging,
});

export const BookAssetListQuery = z.object({
  ...Owner,
  status: z.enum(['active', 'disposed']).optional(),
  ...Paging,
});

export const BookPeriodListQuery = z.object({
  ...Owner,
  status: z.enum(['open', 'checked', 'approved', 'closed', 'filed']).optional(),
  ...Paging,
});

export const BookCompanyQuery = z.object({ entityId: Uuid });

export const BookChartQuery = z.object({ entity: Uuid });

export const BookSpanQuery = z.object({
  entityId: Uuid,
  from: Month.optional(),
  to: Month.optional(),
});

export const BookLedgerQuery = z.object({
  accountId: Uuid,
  from: Month.optional(),
  to: Month.optional(),
  ...Paging,
});

export const BookOpenItemsQuery = z.object({ entityId: Uuid, asOf: IsoDate.optional() });

export const BookYearQuery = z.object({ entityId: Uuid, year: Year });

export const BookCategoriesQuery = z.object({ year: Year });

export const BookRuleParams = z.object({ rule: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/) });

export const BookCompanyMonthParams = z.object({ entityId: Uuid, period: Month });

export const BookFirmMonthParams = z.object({ period: Month });

/** A bank statement of the firm's files whose movements go to one account of the company. */
export const BookStatementBody = z
  .object({
    entityId: Uuid,
    accountId: Uuid,
    fileId: Uuid,
    /** Which bank account of the file, when it holds statements of more than one. */
    iban: z
      .string()
      .regex(/^[A-Z]{2}[0-9A-Z]{13,32}$/)
      .optional(),
  })
  .strict();
