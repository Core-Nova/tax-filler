/**
 * Why a row taken from a document waits for a person. The service keeps the keys of the rule pack's `personReasons` and
 * two of its own; the pack's texts come only with a proposal, so the sentences of the stored keys are in the copy.
 */
const KNOWN = [
  'no_rule',
  'partner_country_missing',
  'partner_place',
  'no_vat_reason_missing',
  'foreign_vat',
  'supply_missing',
  'customs_document_needed',
  'customs_vat_paid',
  'credit_decision',
  'credit_exception',
  'protocol_needed',
  'partner_id_missing',
  'rate_unknown',
  'vat_mismatch',
  'unconfirmed_rule',
  'other_period',
];

/** The copy key of a reason; one this version does not know gets the general sentence. */
export const reasonKey = (code: string): string =>
  `firm.vat.reason.${KNOWN.includes(code) ? code : 'other'}`;
