// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `VatLedgerRow` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatLedgerRow(
    val number: Int,
    val ref: String? = null,
    val branch: Int? = null,
    val documentType: String,
    val documentNumber: String,
    val documentDate: LocalDate?,
    val partnerId: String? = null,
    val partnerName: String? = null,
    val subject: String? = null,
    val operationKind: String? = null,
    val amounts: Map<String, String>,
    val taxEventDate: LocalDate? = null,
    val expenseKind: String? = null,
)
