// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `PoaApproval` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PoaApproval(
    val signerName: String,
    val approvedAt: Instant,
    val withFullText: Boolean,
    val textVersion: String?,
    val contentHash: String?,
    val current: Boolean,
)
