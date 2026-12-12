package bg.taxfiller.identity.model

/** Verified ways to reach an account. [email] null means there is none to use, for whatever reason. Accounts have no phone number. */
data class ContactPoints(
    val email: String?,
)
