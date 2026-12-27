// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `VatEntryData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatEntryData(
    val periodId: UUID,
    val entityId: UUID,
    val clientId: UUID,
    val ledger: String,
    val documentType: String,
    val documentNumber: String,
    val documentDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    val branch: Int? = null,
    val partnerId: String? = null,
    val partnerName: String? = null,
    val subject: String? = null,
    val operationKind: String? = null,
    val expenseKind: String? = null,
    val amounts: Map<String, String>,
    val acceptDuplicate: Boolean,
    val duplicates: Int,
    val source: String,
    val documentId: UUID? = null,
    val documentVersion: Int? = null,
    val importId: UUID? = null,
    val needsPerson: List<String>,
    val orderNo: Int? = null,
    val createdBy: String,
)
