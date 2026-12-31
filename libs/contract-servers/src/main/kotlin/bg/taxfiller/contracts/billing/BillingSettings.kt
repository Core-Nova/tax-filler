// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `BillingSettings` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BillingSettings(
    val paymentTermDays: Int? = null,
    val pauseOnOverdue: Boolean? = null,
    val overdueDays: Int? = null,
    val firstInvoiceNumber: Long? = null,
    val seriesStarted: Boolean? = null,
    val debitNoticeDays: Int? = null,
    val issuer: InvoiceParty? = null,
    val vatRegistered: Boolean? = null,
    val noVatReason: String? = null,
)
