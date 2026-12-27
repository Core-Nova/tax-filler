// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `PayrollContractPatch` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollContractPatch(
    val personId: UUID? = null,
    val number: String? = null,
    val signedOn: LocalDate? = null,
    val startedOn: LocalDate? = null,
    val endedOn: LocalDate? = null,
    val main: Boolean? = null,
    val registerStartedOn: LocalDate? = null,
    val registerEndedOn: LocalDate? = null,
    val terms: List<PayrollContractTerms>? = null,
)
