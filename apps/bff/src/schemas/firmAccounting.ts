import { z } from 'zod';
import { uuid, wholeNumber } from './formats.js';

/**
 * Request shapes of the firm's accounting routes (TX15, contracts/openapi/bff-firm.yaml). The BFF bounds sizes and
 * shapes; accounting-service validates the fields, tax-engine the codes and amounts.
 */

const Uuid = uuid();
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const Cursor = z.string().max(200);
const pageOf = (max: number) => z.coerce.number().int().min(1).max(max);

export const ProfileListQuery = z.object({
  client: Uuid.optional(),
  entity: Uuid.optional(),
  status: z.enum(['active', 'archived']).optional(),
  limit: pageOf(100).optional(),
  cursor: Cursor.optional(),
});

export const OnDayQuery = z.object({ date: IsoDate });

export const AccountingSettingsBody = z
  .object({ version: wholeNumber().min(0), requireApproval: z.boolean() })
  .strict();

export const VatPeriodListQuery = z.object({
  client: Uuid.optional(),
  entity: Uuid.optional(),
  status: z.enum(['open', 'checked', 'approved', 'closed', 'filed']).optional(),
  limit: pageOf(100).optional(),
  cursor: Cursor.optional(),
});

export const VatEntryListQuery = z.object({
  client: Uuid.optional(),
  entity: Uuid.optional(),
  period: Uuid.optional(),
  ledger: z.enum(['sales', 'purchases']).optional(),
  status: z.enum(['draft', 'ready', 'excluded']).optional(),
  source: z.enum(['typed', 'document', 'import']).optional(),
  q: z.string().max(200).optional(),
  duplicates: z.enum(['true', 'false']).optional(),
  limit: pageOf(500).optional(),
  cursor: Cursor.optional(),
});

export const VatBulkBody = z
  .object({
    action: z.enum(['mark_ready', 'exclude', 'mark_draft']),
    ids: z.array(Uuid).min(1).max(500),
  })
  .strict();

/** One package of another program: one to four files; the body limit of the route bounds their size. */
export const VatFilesBody = z
  .object({
    files: z
      .array(
        z
          .object({
            name: z.string().min(1).max(100),
            contentBase64: z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/),
          })
          .strict(),
      )
      .min(1)
      .max(4),
  })
  .strict();

export const VatSnapshotFileParams = z.object({
  id: Uuid,
  revision: z.coerce.number().int().min(1).max(100_000),
  name: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/),
});

/** One close of a company's tax year. */
export const CorporateSnapshotParams = z.object({
  id: Uuid,
  revision: z.coerce.number().int().min(1).max(100_000),
});

export const TaxYearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

/** The months of one entity with their result: each is computed, so a page is at most a year. */
export const VatMonthsQuery = z.object({
  entity: Uuid,
  limit: pageOf(12).default(12),
  cursor: Cursor.optional(),
});

export const VatFirmMonthParams = z.object({ period: Month });
