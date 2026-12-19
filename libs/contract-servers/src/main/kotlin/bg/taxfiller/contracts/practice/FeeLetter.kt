// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `FeeLetter` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FeeLetter(
    val id: UUID,
    val clientId: UUID,
    val proposalId: UUID,
    val status: String,
    val lines: List<FeeLetterLine>,
    val createdAt: Instant,
    val sentAt: Instant? = null,
)
