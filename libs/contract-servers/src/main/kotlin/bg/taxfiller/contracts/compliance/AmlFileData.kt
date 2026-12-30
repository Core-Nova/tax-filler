// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `AmlFileData` of contracts/openapi/compliance.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AmlFileData(
    val clientId: UUID? = null,
    val rating: String? = null,
    val ratingReasons: List<String>? = null,
    val answers: AmlAnswers? = null,
    val checks: List<AmlCheck>? = null,
    val owners: List<BeneficialOwner>? = null,
    val documents: List<AmlDocumentRef>? = null,
    val preparedBy: String? = null,
    val submittedAt: Instant? = null,
    val approvedBy: String? = null,
    val approvedAt: Instant? = null,
    val lastReview: LocalDate? = null,
    val nextReview: LocalDate? = null,
    val keepUntil: LocalDate? = null,
    val retention: AmlRetention? = null,
    val hold: AmlHold? = null,
    val note: String? = null,
)
