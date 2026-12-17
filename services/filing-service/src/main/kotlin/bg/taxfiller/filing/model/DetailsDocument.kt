package bg.taxfiller.filing.model

/**
 * The sealed details document of a case (CY10): the personal data of "Your details" that the pack's `details.yaml`
 * marks `sealed`, stored as one JSON document encrypted in `taxpayer_details.details_enc`. [schemaVersion] is the
 * version of the details schema it was written with (`schemaVersion` of BG/2026 `details.yaml`); a document of an
 * older version is upgraded when it is read ([bg.taxfiller.filing.mapper.TaxpayerDetailsMapper]). Keys are the field
 * names of the details API. Names and contact data stay plain columns (display, reminders); the computation inputs stay
 * the plain `details` jsonb (the engine reads them).
 */
data class DetailsDocument(
    val schemaVersion: Int = CURRENT_SCHEMA,
    val egn: String? = null,
    val iban: String? = null,
    val address: String? = null,
    val taxResidence: String? = null,
    val children: List<ChildDetails> = emptyList(),
    val spouse: SpouseDetails? = null,
    val repairedHome: HomeAddress? = null,
) {
    /** The schema version this release writes. */
    companion object {
        /** `schemaVersion` of the details schema the document follows (BG/2026 `details.yaml`, pack 2026.0.19). */
        const val CURRENT_SCHEMA = 1
    }
}
