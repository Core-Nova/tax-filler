import { z } from 'zod';

export const CaseParams = z.object({ id: z.string().uuid() });
export const PreparationParams = z.object({
  id: z.string().uuid(),
  preparationId: z.string().uuid(),
});

/** `?reveal=egn`; any other value is dropped, not an error. */
export const RevealQuery = z.object({ reveal: z.literal('egn') });
export const InlineQuery = z.object({ inline: z.literal('1') });

const text = (max: number) => z.string().max(max).nullable().optional();

/** `PutDetailsRequest` of filing.yaml. Unknown fields are refused rather than dropped. */
export const PutDetailsBody = z
  .object({
    firstName: text(100),
    middleName: text(100),
    lastName: text(100),
    egn: text(40),
    iban: text(60),
    address: text(400),
    phone: text(60),
    email: text(200),
    details: z
      .record(z.string().regex(/^[a-z_.]{1,60}$/), z.union([z.string().max(40), z.number()]))
      .optional(),
  })
  .strict();

export const PrepareBody = z.object({
  acknowledged: z.array(z.string().min(1).max(80)).max(50),
});
