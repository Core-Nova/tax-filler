package bg.taxfiller.engine.dto

import java.time.LocalDate

/**
 * Answer of `GET /v1/{country}/{year}/pack` (CY05): the header of the jurisdiction's current pack (`pack.yaml`), so a
 * caller learns the currency, languages and version without loading the questions. Rule pack data only.
 */
data class PackHeaderResponse(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val packChecksum: String,
    /** ISO 4217 code: money of every computation of this pack is in it (CY06). */
    val currency: String,
    val languages: List<String>,
    val filingDeadline: LocalDate?,
)
