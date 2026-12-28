package bg.taxfiller.billing.model

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** The kinds of saved payment method (AF40): a card, or a direct-debit mandate on a bank account. */
object MethodKinds {
    const val CARD = "card"
    const val DIRECT_DEBIT = "direct_debit"
    val ALL = setOf(CARD, DIRECT_DEBIT)

    /** The flag each kind sits behind. */
    fun flagOf(kind: String): String = if (kind == DIRECT_DEBIT) FeatureFlags.DIRECT_DEBIT else FeatureFlags.SAVED_METHODS
}

/** A saved method's life: pending (the contact is on the provider's page) → active (the provider confirmed) → removed. */
object MethodStatus {
    const val PENDING = "pending"
    const val ACTIVE = "active"
    const val REMOVED = "removed"
}

/**
 * A payment method of a client group saved with the payment provider. [providerToken] is the provider's reference for
 * charging it (never shown); [brand], [last4], the expiry and [mandateReference] are display hints. No card number,
 * IBAN or security code is ever here (PCI SAQ-A: the provider's hosted page takes them).
 */
data class SavedMethod(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val kind: String,
    val status: String,
    val provider: String,
    val setupRef: String,
    val setupUrl: String,
    val providerToken: String? = null,
    val brand: String? = null,
    val last4: String? = null,
    val expMonth: Int? = null,
    val expYear: Int? = null,
    val mandateReference: String? = null,
    val createdBy: String,
    val createdAt: Instant,
    val activatedAt: Instant? = null,
)

/** What the provider reports about a method once its hosted page saved it. */
data class MethodDetails(
    val token: String,
    val last4: String,
    val brand: String? = null,
    val expMonth: Int? = null,
    val expYear: Int? = null,
    val mandateReference: String? = null,
)

/** The saved methods a contact sees and the kinds their firm offers (by flag). */
data class MethodListView(
    val items: List<SavedMethod>,
    val offered: List<String>,
)

/** A method being saved: the provider's page the contact goes to. */
data class MethodSetupView(
    val method: SavedMethod,
    val setupUrl: String,
)

object AttemptKinds {
    /** The contact asked to pay with a saved card. */
    const val CHARGE = "charge"

    /** The direct-debit sweep collects on the due date. */
    const val COLLECTION = "collection"
}

object AttemptStatus {
    const val SCHEDULED = "scheduled"
    const val PENDING = "pending"

    /** OP14: the provider asked for a customer step (3-D Secure); the outcome comes through the webhook. */
    const val REQUIRES_ACTION = "requires_action"
    const val SUCCEEDED = "succeeded"
    const val FAILED = "failed"
    const val CANCELLED = "cancelled"

    /** Waiting for the provider's notice: a webhook outcome is taken only in these. */
    val AWAITING_PROVIDER = setOf(PENDING, REQUIRES_ACTION)

    /** Waiting for its collection day; the sweep that moves it to [PENDING] is the one that asks the provider. */
    val WAITING = setOf(SCHEDULED)
}

/** Why an attempt failed or was cancelled (codes only; the provider's own text is never kept). */
object FailureReasons {
    const val CARD_DECLINED = "card_declined"
    const val INSUFFICIENT_FUNDS = "insufficient_funds"
    const val EXPIRED_METHOD = "expired_method"
    const val MANDATE_REVOKED = "mandate_revoked"

    /** OP14: the customer did not finish the provider's extra step (3-D Secure), or the step failed. */
    const val AUTHENTICATION_FAILED = "authentication_failed"
    const val PROVIDER_UNAVAILABLE = "provider_unavailable"
    const val METHOD_REMOVED = "method_removed"
    const val OTHER = "other"
    private val FROM_PROVIDER = setOf(CARD_DECLINED, INSUFFICIENT_FUNDS, EXPIRED_METHOD, MANDATE_REVOKED, AUTHENTICATION_FAILED)

    /** A provider's failure code as one of ours (`other` for anything unknown). */
    fun of(code: String?): String = code?.takeIf { it in FROM_PROVIDER } ?: OTHER
}

/** One payment of an invoice with a saved method; the outcome comes from the provider's webhook. */
data class PaymentAttempt(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val invoiceId: UUID,
    val methodId: UUID,
    val kind: String,
    val status: String,
    val amount: BigDecimal,
    val currency: String,
    val provider: String,
    val requestedBy: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val idempotencyKey: UUID? = null,
    val providerRef: String? = null,
    val collectOn: LocalDate? = null,
    val notifiedOn: LocalDate? = null,
    val failureReason: String? = null,
    /** OP14: the provider's page where the customer finishes the payment, while the attempt is `requires_action`. */
    val actionUrl: String? = null,
)

/** What the service asks the provider to save: [methodId] comes back in the webhook as `setupId`. */
data class SetupRequest(
    val methodId: UUID,
    val kind: String,
)

/** The provider's setup: its reference and the hosted page the contact is sent to. */
data class SetupStart(
    val providerRef: String,
    val url: String,
)

/**
 * An off-session payment with a saved method: [attemptId] comes back in the webhook as `chargeId`; [idempotencyKey]
 * lets the provider take a repeated request once; [reference] is the invoice number.
 */
data class ChargeRequest(
    val attemptId: UUID,
    val providerToken: String,
    val kind: String,
    val amount: BigDecimal,
    val currency: String,
    val idempotencyKey: String,
    val reference: String,
)
