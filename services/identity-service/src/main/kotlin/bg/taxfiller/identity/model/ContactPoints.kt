package bg.taxfiller.identity.model

/**
 * Verified ways to reach an account. [email] null means there is none to use, for whatever reason; [phone] is the
 * verified E.164 number (AF21), null when there is none, it is not verified, or `identity.phone_number` is off.
 */
data class ContactPoints(
    val email: String?,
    val phone: String? = null,
) {
    /** Never prints an address or a number. */
    override fun toString(): String = "ContactPoints(email=${shown(email)}, phone=${shown(phone)})"

    private fun shown(value: String?): String = if (value == null) "none" else "set"
}
