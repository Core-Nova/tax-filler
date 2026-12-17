package bg.taxfiller.jurisdiction

/**
 * The neutral kind of an identifier, as the field types of a details schema name it (`personal_id`, `company_id`,
 * `iban`). A country may have several schemes of one kind (a citizen's and a foreigner's personal number).
 */
enum class IdentifierKind(
    val fieldType: String,
) {
    PERSONAL_ID("personal_id"),
    COMPANY_ID("company_id"),
    IBAN("iban"),
}

/** The outcome of checking one identifier. Neither case carries the raw input, so a result can be logged safely. */
sealed interface IdentifierCheck {
    /** The identifier is valid; [normalised] is the form to store (spaces removed, upper case where it applies). */
    data class Valid(
        val normalised: String,
    ) : IdentifierCheck {
        override fun toString(): String = "Valid"
    }

    /** The identifier is not valid, for the stable reason [code] (for example `invalid_checksum`). */
    data class Invalid(
        val code: String,
    ) : IdentifierCheck
}

/**
 * Checks one identifier scheme of a country: shape, check digits, normalisation. Stateless and pure; never logs the
 * value it checks.
 */
interface IdentifierValidator {
    /** The neutral kind this scheme is. */
    val kind: IdentifierKind

    /** The scheme's own name within its country, in lower case (for example the name of a national personal number). */
    val scheme: String

    /** Checks [raw] as typed by a person or read from a document. */
    fun check(raw: String): IdentifierCheck
}
