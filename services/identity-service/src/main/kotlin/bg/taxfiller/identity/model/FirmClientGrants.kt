package bg.taxfiller.identity.model

import java.time.LocalDate
import java.util.UUID

/**
 * AF57 (flag `portal.questionnaire`): what a portal contact gives the firm she is a contact of, in person, so that the
 * firm may read and prepare her return of [taxYear] in [country] (`POST /v1/delegations/firm`). [lastDay] is the grant's
 * last day (inclusive); null means as long as a grant may last (`delegation.maxGrantMonths`).
 */
data class FirmClientGrantRequest(
    val firmId: UUID,
    val taxYear: Int,
    val country: String,
    val scopes: Set<String>,
    val lastDay: LocalDate?,
)

/** The grant the contact holds for the firm now, and whether this request made it (else an equal live one was kept). */
data class FirmClientGrantOutcome(
    val grant: DelegationGrant,
    val created: Boolean,
)
