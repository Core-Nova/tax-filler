import { z } from 'zod';
import { uuid } from './formats.js';

/**
 * Request shapes of the portal's saved payment methods and payments with them (AF40, contracts/openapi/bff-firm.yaml,
 * tag `portal`). Only ids and a kind: card numbers and IBANs are typed on the payment provider's page, never here.
 */

const Uuid = uuid();

export const SavePaymentMethodBody = z
  .object({ clientId: Uuid, kind: z.enum(['card', 'direct_debit']) })
  .strict();

export const ChargeBody = z.object({ paymentMethodId: Uuid }).strict();
