// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `PortalProposalLinesItem` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PortalProposalLinesItem(
    val serviceKey: String? = null,
    val entityId: UUID? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val fee: Money? = null,
    val previousFee: Money? = null,
)
