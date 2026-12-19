package bg.taxfiller.identity.dto

/**
 * Answer to a service; `email` and `phone` are always present and null when the account cannot be written to or texted.
 * `phone` is only ever a verified E.164 number (AF21).
 */
data class ContactPointsDto(
    val email: String?,
    val phone: String?,
) {
    /** Never prints an address or a number. */
    override fun toString(): String = "ContactPointsDto(***)"
}
