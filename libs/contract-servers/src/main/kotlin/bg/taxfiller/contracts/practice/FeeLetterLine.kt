// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `FeeLetterLine` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FeeLetterLine(
    val serviceKey: String,
    val entityId: UUID? = null,
    val periodFrom: LocalDate,
    val periodTo: LocalDate? = null,
    val previousFee: Money,
    val newFee: Money,
    val effectiveFrom: LocalDate,
)
