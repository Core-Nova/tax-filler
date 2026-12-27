// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `VatEntryPatch` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatEntryPatch(
    val ledger: String? = null,
    val documentType: String? = null,
    val documentNumber: String? = null,
    val documentDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    val branch: Int? = null,
    val partnerId: String? = null,
    val partnerName: String? = null,
    val subject: String? = null,
    val operationKind: String? = null,
    val expenseKind: String? = null,
    val amounts: Map<String, String>? = null,
    val acceptDuplicate: Boolean? = null,
)
