// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `AmlRound` of contracts/openapi/compliance.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AmlRound(
    val round: Int,
    val closedAt: Instant,
    val closedBy: String,
    val data: AmlFileData,
)
