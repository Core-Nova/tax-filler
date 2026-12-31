// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `CreditNoteInput` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CreditNoteInput(
    val reason: String,
    val amount: Money? = null,
    val lines: List<CreditLineInput>? = null,
    val taxEventDate: LocalDate? = null,
    val recipient: InvoiceParty? = null,
)
