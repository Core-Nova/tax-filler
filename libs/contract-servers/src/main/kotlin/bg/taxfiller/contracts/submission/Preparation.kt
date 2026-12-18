// GENERATED from contracts/openapi/submission.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.submission

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Preparation` of contracts/openapi/submission.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Preparation(
    val id: UUID,
    val caseId: UUID,
    val taxYear: Int,
    val country: String? = null,
    val jurisdiction: Jurisdiction? = null,
    val currency: String,
    val caseVersion: Int,
    val rulePackVersion: String? = null,
    val rulePackChecksum: String? = null,
    val status: String,
    val createdAt: Instant,
    val createdBy: UUID,
    val channels: List<String>,
    val electronicOnly: Boolean,
    val electronicOnlyReason: String? = null,
)
