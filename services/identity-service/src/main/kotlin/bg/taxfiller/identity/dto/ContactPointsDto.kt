package bg.taxfiller.identity.dto

/** Answer to a service; `email` is always present and null when the account cannot be written to. */
data class ContactPointsDto(
    val email: String?,
)
