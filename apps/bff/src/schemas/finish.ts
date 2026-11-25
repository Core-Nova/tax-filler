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
const flag = z.boolean().nullable().optional();

const OtherParent = z
  .object({
    firstName: text(100),
    middleName: text(100),
    lastName: text(100),
    personalId: text(40),
  })
  .strict();

/** One child of forms 2005 and 2006, as `Child` in filing.yaml. Unknown fields are refused. */
const Child = z
  .object({
    firstName: text(100),
    middleName: text(100),
    lastName: text(100),
    personalId: text(40),
    birthDate: text(20),
    residence: text(10),
    role: text(40),
    notInStateCare: flag,
    disabled: flag,
    disabilityDecision: z
      .object({ number: text(100), date: text(20), validUntil: text(20) })
      .strict()
      .nullable()
      .optional(),
    otherParent: OtherParent.nullable().optional(),
  })
  .strict();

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
    taxResidence: text(10),
    /** The children of forms 2005 and 2006 (filing.yaml `Child`); filing-service validates each field. */
    children: z.array(Child).max(20).nullable().optional(),
  })
  .strict();

export const PrepareBody = z.object({
  acknowledged: z.array(z.string().min(1).max(80)).max(50),
});
