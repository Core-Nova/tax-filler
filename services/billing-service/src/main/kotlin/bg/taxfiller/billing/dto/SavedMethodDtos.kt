package bg.taxfiller.billing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

// AF40 schemas of contracts/openapi/billing.yaml: saved payment methods and payments with them. Display hints only:
// never a card number, an IBAN or the provider's token.

/** `SavedMethod`: a saved card or direct-debit mandate of a client group as its contacts see it. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class SavedMethodData(
    val id: UUID,
    val clientId: UUID,
    val kind: String,
    val status: String,
    val brand: String? = null,
    val last4: String? = null,
    val expMonth: Int? = null,
    val expYear: Int? = null,
    val mandateReference: String? = null,
    val createdAt: Instant,
    val activatedAt: Instant? = null,
)

/** `SavedMethodList`: the active methods of the contact's client groups and the kinds the firm offers. */
data class SavedMethodList(
    val items: List<SavedMethodData>,
    val offered: List<String>,
)

/** `SavedMethodInput`: which client group saves which kind of method. */
data class SavedMethodInput(
    @field:NotNull val clientId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = "card|direct_debit") val kind: String? = null,
)

/** `SavedMethodSetup`: the method being saved (pending) and the provider's page to save it on. */
data class SavedMethodSetup(
    val method: SavedMethodData,
    val setupUrl: String,
)

/** `ChargeInput`: the saved card to pay the invoice with. */
data class ChargeInput(
    @field:NotNull val paymentMethodId: UUID? = null,
)

/** `PaymentAttempt`: a payment of the invoice with a saved method and how it went. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PaymentAttemptData(
    val id: UUID,
    val invoiceId: UUID,
    val paymentMethodId: UUID,
    val kind: String,
    val status: String,
    val amount: MoneyData,
    val collectOn: LocalDate? = null,
    val failureReason: String? = null,
    /** OP14: the payment provider's page where the customer finishes the payment, while `requires_action`. */
    val actionUrl: String? = null,
    val createdAt: Instant,
    val updatedAt: Instant,
)

/** `PaymentAttemptList`: an invoice's attempts, newest first. */
data class PaymentAttemptList(
    val items: List<PaymentAttemptData>,
)
