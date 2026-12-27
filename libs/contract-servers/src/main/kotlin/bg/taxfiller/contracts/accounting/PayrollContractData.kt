// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `PayrollContractData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollContractData(
    val entityId: UUID,
    val clientId: UUID,
    val personId: UUID,
    val number: String,
    val signedOn: LocalDate?,
    val startedOn: LocalDate,
    val endedOn: LocalDate?,
    val main: Boolean,
    val registerStartedOn: LocalDate?,
    val registerEndedOn: LocalDate?,
    val terms: List<PayrollContractTerms>,
)
