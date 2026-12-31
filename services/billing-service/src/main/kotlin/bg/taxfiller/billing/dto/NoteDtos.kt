package bg.taxfiller.billing.dto

import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.LocalDate
import java.util.UUID

// V50: the bodies of a credit note and a debit note to an issued invoice (contracts/openapi/billing.yaml). Amounts are in
// the currency of the document they change; the service puts the note in the currency of its issue date.

private const val NET = "^-?[0-9]+(\\.[0-9]{1,2})?$"

/** `CreditNoteInput`: why, and how much: [amount] with VAT, or [lines], or neither for all that is not credited yet. */
data class CreditNoteInput(
    @field:NotBlank @field:Size(max = 500) val reason: String? = null,
    @field:Valid val amount: MoneyData? = null,
    @field:Size(min = 1, max = 100) @field:Valid val lines: List<CreditLineInput>? = null,
    val taxEventDate: LocalDate? = null,
    @field:Valid val recipient: PartyData? = null,
)

/** `CreditLineInput`: a line of the invoice and how much of its net to credit (all that is left when out). */
data class CreditLineInput(
    @field:NotNull val lineId: UUID? = null,
    @field:Pattern(regexp = NET) val net: String? = null,
)

/** `DebitNoteInput`: why, and the lines of the increase, written by hand. */
data class DebitNoteInput(
    @field:NotBlank @field:Size(max = 500) val reason: String? = null,
    @field:NotEmpty @field:Size(max = 100) @field:Valid val lines: List<InvoiceLine>? = null,
    val dueDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    @field:Valid val recipient: PartyData? = null,
)
