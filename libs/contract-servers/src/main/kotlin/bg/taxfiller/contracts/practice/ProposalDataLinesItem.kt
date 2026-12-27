// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `ProposalDataLinesItem` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ProposalDataLinesItem(
    val serviceKey: String,
    val entityId: UUID? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val fee: Money,
    val previousFee: Money? = null,
    val engagementId: UUID? = null,
    val period: String? = null,
    val feeUnit: String? = null,
    val minimumFee: Money? = null,
    val percent: String? = null,
    val percentOf: String? = null,
    val documentBands: List<DocumentBand>? = null,
)
