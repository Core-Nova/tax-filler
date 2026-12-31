// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `InvoiceData` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class InvoiceData(
    val kind: String? = null,
    val clientId: UUID? = null,
    val entityId: UUID? = null,
    val period: String? = null,
    val currency: String? = null,
    val lines: List<InvoiceLine>? = null,
    val net: Money? = null,
    val vat: Money? = null,
    val total: Money? = null,
    val number: String? = null,
    val issueDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    val dueDate: LocalDate? = null,
    val issuedBy: String? = null,
    val creditOf: UUID? = null,
    val creditedBy: UUID? = null,
    val creditReason: String? = null,
    val paid: Money? = null,
    val paidOn: LocalDate? = null,
    val note: String? = null,
    val issuer: InvoiceParty? = null,
    val recipient: InvoiceParty? = null,
    val original: InvoiceOriginal? = null,
    val warnings: List<String>? = null,
    val credited: Money? = null,
    val creditedLines: List<CreditedLine>? = null,
    val creditNoteIds: List<UUID>? = null,
    val debitNoteIds: List<UUID>? = null,
    val debitOf: UUID? = null,
    val invoiceRef: InvoiceReference? = null,
    val noteReason: String? = null,
)
