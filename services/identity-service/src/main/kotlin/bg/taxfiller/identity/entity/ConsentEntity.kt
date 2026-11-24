package bg.taxfiller.identity.entity

import java.time.Instant

/** One row of `consent`: what the user agreed to, which version of the text, and when. */
data class ConsentEntity(
    val kind: String,
    val version: String,
    val givenAt: Instant,
)
