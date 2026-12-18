// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `IntakeFormData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class IntakeFormData(
    val clientId: UUID,
    val templateKey: String? = null,
    val sentAt: Instant? = null,
    val submittedAt: Instant? = null,
    val answers: List<IntakeFormDataAnswersItem>? = null,
)
