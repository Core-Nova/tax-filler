import { z } from 'zod';

const text = (max: number) => z.string().max(max).nullable().optional();

/** `FirmLegalDetailsUpdate`: the whole record; practice-service says what is missing. */
export const LegalDetailsBody = z
  .object({
    name: text(160),
    seat: text(120),
    address: text(300),
    phone: text(30),
    email: text(254),
    registerEntry: text(160),
    vatRegistered: z.boolean().nullable().optional(),
    vatNumber: text(14),
  })
  .strict();

/** `SettleWithdrawalRequest`: how much of each single piece of work was done, a decimal string in percent. */
export const SettlementBody = z
  .object({
    lines: z
      .array(
        z
          .object({
            index: z.number().int().min(0).max(49),
            performedPercent: z.string().regex(/^\d{1,3}(\.\d{1,2})?$/),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict();
