package bg.taxfiller.billing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.LocalDate
import java.util.UUID

// The schemas of contracts/openapi/billing.yaml: a create's body, an edit after the merge patch, and `data` in every
// response. Fields are nullable so a missing one is a 400 `validation_failed` naming it, not a parse error. Member ids
// are account ids (token `sub`). Amounts are decimal strings, never floating point.

private const val PERIOD = "^[0-9]{4}-(0[1-9]|1[0-2])$"
private const val AMOUNT = "^-?[0-9]+(\\.[0-9]{1,2})?$"

/** `Money`: a decimal amount as a string and its currency (the currency of the period's year, `currency-since`, CY06). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class MoneyData(
    @field:NotNull @field:Pattern(regexp = AMOUNT) val amount: String? = null,
    @field:NotNull @field:Pattern(regexp = "BGN|EUR") val currency: String? = null,
)

/** `InvoiceLine`: what the caller sends, and the id, service and amounts the service fills in. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class InvoiceLine(
    val id: UUID? = null,
    @field:Size(max = 200) val description: String? = null,
    @field:Pattern(regexp = "^[0-9]{1,6}(\\.[0-9]{1,3})?$") val quantity: String? = null,
    @field:Pattern(regexp = AMOUNT) val unitPrice: String? = null,
    @field:Pattern(regexp = "^[0-9]{1,2}(\\.[0-9]{1,2})?$") val vatRate: String? = null,
    val engagementId: UUID? = null,
    val extraWorkId: UUID? = null,
    val jobId: UUID? = null,
    val serviceKey: String? = null,
    @field:Pattern(regexp = AMOUNT) val net: String? = null,
    @field:Pattern(regexp = AMOUNT) val vat: String? = null,
    @field:Pattern(regexp = AMOUNT) val total: String? = null,
)

/** `InvoiceCreate`: the client group, the period billed, the lines and the dates a draft may carry. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class InvoiceCreate(
    @field:NotNull val clientId: UUID? = null,
    val entityId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = PERIOD) val period: String? = null,
    @field:NotNull @field:Size(max = 100) @field:Valid val lines: List<InvoiceLine>? = null,
    val dueDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    @field:Size(max = 500) val note: String? = null,
)

/**
 * `InvoiceData`: the invoice or credit note. `PATCH` of a draft changes [entityId], [period], [lines], [dueDate],
 * [taxEventDate] and [note]; the rest is kept by the service.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class InvoiceData(
    @field:Pattern(regexp = "invoice|credit_note") val kind: String? = null,
    val clientId: UUID? = null,
    val entityId: UUID? = null,
    @field:Pattern(regexp = PERIOD) val period: String? = null,
    @field:Pattern(regexp = "BGN|EUR") val currency: String? = null,
    @field:Size(max = 100) @field:Valid val lines: List<InvoiceLine>? = null,
    @field:Valid val net: MoneyData? = null,
    @field:Valid val vat: MoneyData? = null,
    @field:Valid val total: MoneyData? = null,
    @field:Pattern(regexp = "^[0-9]{10}$") val number: String? = null,
    val issueDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    val dueDate: LocalDate? = null,
    val issuedBy: String? = null,
    val creditOf: UUID? = null,
    val creditedBy: UUID? = null,
    @field:Size(max = 500) val creditReason: String? = null,
    @field:Valid val paid: MoneyData? = null,
    val paidOn: LocalDate? = null,
    @field:Size(max = 500) val note: String? = null,
)

/** `ExtraWorkData`: billable work outside the engagements' fees; [invoiceId] is set by the service when it is billed. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ExtraWorkData(
    @field:NotNull val clientId: UUID? = null,
    val entityId: UUID? = null,
    @field:NotBlank @field:Size(max = 200) val description: String? = null,
    @field:NotNull val workDate: LocalDate? = null,
    @field:Pattern(regexp = "^[0-9]{1,4}(\\.[0-9]{1,2})?$") val hours: String? = null,
    @field:NotNull @field:Valid val amount: MoneyData? = null,
    val invoiceId: UUID? = null,
    @field:Size(max = 500) val note: String? = null,
)
